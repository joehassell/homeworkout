import Capacitor
import StoreKit

/// StoreKit 2 In-App Purchase bridge for Capacitor.
/// Handles subscriptions (monthly, yearly) and non-consumables (lifetime, founders).
@objc(IAPPlugin)
public class IAPPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IAPPlugin"
    public let jsName = "IAPPlugin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getEntitlement", returnType: CAPPluginReturnPromise),
    ]

    // Product IDs. js/iap.js and ios/App/Products.storekit list the same
    // four; tests/unit/purchases.test.js checks they match.
    static let monthlyID = "com.nomaen.homeworkout.pro.monthly"
    static let yearlyID = "com.nomaen.homeworkout.pro.yearly"
    static let lifetimeID = "com.nomaen.homeworkout.pro.lifetime"
    static let foundersID = "com.nomaen.homeworkout.pro.lifetime.founders"
    private static let productIDs: Set<String> = [monthlyID, yearlyID, lifetimeID, foundersID]

    // Cache. Plugin calls run on Capacitor's bridge queue and StoreKit
    // answers on other threads, so the cache is only touched on the main actor.
    @MainActor private var cachedProducts: [Product] = []
    private var transactionTask: Task<Void, Never>?

    // ── Lifecycle ────────────────────────────────────────

    public override func load() {
        super.load()
        // Listen for transactions made outside a purchase call: renewals,
        // refunds, Ask to Buy approvals, offer codes, other devices.
        transactionTask = Task { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                await transaction.finish()
                await self?.refreshEntitlementAndNotify()
            }
        }
    }

    deinit {
        transactionTask?.cancel()
    }

    // ── getProducts ─────────────────────────────────────

    private static func unitName(_ unit: Product.SubscriptionPeriod.Unit) -> String {
        switch unit {
        case .day: return "day"
        case .week: return "week"
        case .month: return "month"
        case .year: return "year"
        default: return "unknown"
        }
    }

    private static func paymentModeName(_ mode: Product.SubscriptionOffer.PaymentMode) -> String {
        switch mode {
        case .freeTrial: return "freeTrial"
        case .payAsYouGo: return "payAsYouGo"
        case .payUpFront: return "payUpFront"
        default: return "other"
        }
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        Task {
            do {
                let products = try await Product.products(for: IAPPlugin.productIDs)
                await MainActor.run { self.cachedProducts = products }

                var mapped: [[String: Any]] = []
                for p in products {
                    var item: [String: Any] = [
                        "id": p.id,
                        "title": p.displayName,
                        "price": NSDecimalNumber(decimal: p.price).doubleValue,
                        "priceString": p.displayPrice,
                        "period": "lifetime",
                    ]
                    if let sub = p.subscription {
                        let unit = sub.subscriptionPeriod.unit
                        item["period"] = unit == .month ? "monthly" : (unit == .year ? "yearly" : "other")
                        item["periodUnit"] = IAPPlugin.unitName(unit)
                        item["periodValue"] = sub.subscriptionPeriod.value
                        // Only offer the intro offer the App Store will
                        // actually give this Apple ID.
                        if let offer = sub.introductoryOffer, await sub.isEligibleForIntroOffer {
                            item["introOffer"] = [
                                "paymentMode": IAPPlugin.paymentModeName(offer.paymentMode),
                                "periodUnit": IAPPlugin.unitName(offer.period.unit),
                                "periodValue": offer.period.value,
                                "periodCount": offer.periodCount,
                                "priceString": offer.displayPrice,
                            ] as [String: Any]
                        }
                    }
                    mapped.append(item)
                }
                call.resolve(["products": mapped])
            } catch {
                NSLog("[IAP] getProducts error: %@", error.localizedDescription)
                call.resolve(["products": [], "error": error.localizedDescription])
            }
        }
    }

    // ── purchase ─────────────────────────────────────────

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId") else {
            call.reject("Missing productId")
            return
        }

        Task {
            // Find the product
            let product: Product
            let cachedProducts = await MainActor.run { self.cachedProducts }
            if let cached = cachedProducts.first(where: { $0.id == productId }) {
                product = cached
            } else {
                // Fetch fresh
                let products = try? await Product.products(for: [productId])
                guard let found = products?.first else {
                    call.resolve(["success": false, "error": "Product not found"])
                    return
                }
                product = found
            }

            do {
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        await refreshEntitlementAndNotify()
                        call.resolve([
                            "success": true,
                            "transactionId": String(transaction.id),
                            "productId": transaction.productID,
                        ])
                    case .unverified(_, let error):
                        call.resolve(["success": false, "error": "Verification failed: \(error.localizedDescription)"])
                    }
                case .userCancelled:
                    call.resolve(["success": false, "error": "cancelled"])
                case .pending:
                    call.resolve(["success": false, "error": "pending"])
                @unknown default:
                    call.resolve(["success": false, "error": "unknown"])
                }
            } catch {
                NSLog("[IAP] purchase error: %@", error.localizedDescription)
                call.resolve(["success": false, "error": error.localizedDescription])
            }
        }
    }

    // ── restore ──────────────────────────────────────────

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            // An explicit Restore asks the App Store for the latest
            // transactions (Apple's guidance); this can show a sign-in sheet.
            var syncError: String? = nil
            do {
                try await AppStore.sync()
            } catch {
                NSLog("[IAP] AppStore.sync failed: %@", error.localizedDescription)
                syncError = error.localizedDescription
            }
            var transactions: [[String: Any]] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result {
                    transactions.append([
                        "productId": transaction.productID,
                        "purchaseDate": ISO8601DateFormatter().string(from: transaction.purchaseDate),
                    ])
                }
            }
            // Update entitlement
            await refreshEntitlementAndNotify()
            var result: [String: Any] = ["transactions": transactions]
            if let e = syncError { result["syncError"] = e }
            call.resolve(result)
        }
    }

    // ── getEntitlement ────────────────────────────────────

    @objc func getEntitlement(_ call: CAPPluginCall) {
        Task {
            let ent = await computeEntitlement()
            call.resolve(ent)
        }
    }

    private func computeEntitlement() async -> [String: Any] {
        var tier = "free"
        var source: String? = nil
        var expiresAt: String? = nil
        var isFounder = false

        // currentEntitlements holds non-revoked purchases and subscriptions
        // that are active or in a billing grace period.
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result,
                  IAPPlugin.productIDs.contains(transaction.productID) else { continue }
            tier = "pro"
            switch transaction.productID {
            case IAPPlugin.foundersID:
                source = "lifetime"
                isFounder = true
                expiresAt = nil
            case IAPPlugin.lifetimeID:
                source = "lifetime"
                expiresAt = nil
            case IAPPlugin.yearlyID where source != "lifetime":
                source = "yearly"
                expiresAt = transaction.expirationDate.map { ISO8601DateFormatter().string(from: $0) }
            case IAPPlugin.monthlyID where source == nil:
                source = "monthly"
                expiresAt = transaction.expirationDate.map { ISO8601DateFormatter().string(from: $0) }
            default:
                break
            }
        }

        var result: [String: Any] = [
            "tier": tier,
            "isFounder": isFounder,
        ]
        if let s = source { result["source"] = s }
        if let e = expiresAt { result["expiresAt"] = e }
        return result
    }

    private func refreshEntitlementAndNotify() async {
        let ent = await computeEntitlement()
        notifyListeners("entitlementChanged", data: ent)
    }
}
