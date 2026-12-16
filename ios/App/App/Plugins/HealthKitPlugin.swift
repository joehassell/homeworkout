import Foundation
import Capacitor
import HealthKit
import ActivityKit

// MARK: - Live Activity Attributes

@available(iOS 16.2, *)
struct WorkoutActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var exerciseName: String
        var phase: String
        var remaining: Int
        var elapsed: Int
        var exerciseIndex: Int
        var exerciseCount: Int
        var countdownDate: Date
        // Optional so activities encoded by older builds still decode.
        var paused: Bool?
    }

    var workoutType: String
}

// MARK: - HealthKit Plugin

@objc(HealthKitPlugin)
public class HealthKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthKitPlugin"
    public let jsName = "HealthKitPlugin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkAuthorizationStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discardWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getBodyWeight", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getDateOfBirth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateLiveActivity", returnType: CAPPluginReturnPromise),
    ]

    private let healthStore = HKHealthStore()
    private let healthQueue = DispatchQueue(label: "com.nomaen.homeworkout.health")
    private var activeWorkoutType: HKWorkoutActivityType = .functionalStrengthTraining
    private var activeWorkoutTypeString: String = ""

    // Session state is written from the bridge queue, HealthKit callbacks
    // and the WatchConnectivity queue, so it sits behind a lock.
    private let stateLock = NSLock()
    private var _activeSessionStart: Date?
    private var _watchOwnsSession = false

    private var activeSessionStart: Date? {
        get { stateLock.lock(); defer { stateLock.unlock() }; return _activeSessionStart }
        set { stateLock.lock(); _activeSessionStart = newValue; stateLock.unlock() }
    }

    /// True once the Watch reports it is recording this workout; the phone
    /// then doesn't save its own copy. Cleared when the phone's workout
    /// ends or is discarded, never by the Watch.
    func setWatchOwnsSession(_ owns: Bool) {
        stateLock.lock(); _watchOwnsSession = owns; stateLock.unlock()
    }

    private var watchOwnsSession: Bool {
        stateLock.lock(); defer { stateLock.unlock() }; return _watchOwnsSession
    }

    // Live Activity (stored as Any to avoid availability issues at the property level)
    private var currentActivityRef: Any?

    public override func load() {
        // A Live Activity outlives the app process. If the app was killed
        // mid-workout, the old activity would sit on the Lock Screen with a
        // frozen timer, so end any that this process didn't start.
        if #available(iOS 16.2, *) {
            Task {
                for activity in Activity<WorkoutActivityAttributes>.activities {
                    if let current = self.currentActivityRef as? Activity<WorkoutActivityAttributes>,
                       current.id == activity.id { continue }
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
            }
        }
    }

    // Lock Screen marks the activity stale (dimmed) if no update arrives by
    // this time after the current phase should have ended.
    private static let liveActivityStaleGrace: TimeInterval = 120

    // MARK: - MET values for calorie estimation

    private static let metValues: [String: Double] = [
        "strength": 5.0,
        "hiit": 8.0,
        "conditioning": 6.0,
        "functional": 5.0,
        "groundflow": 4.0,
    ]

    // MARK: - Workout type mapping

    private func mapWorkoutType(_ type: String) -> HKWorkoutActivityType {
        switch type {
        case "strength": return .traditionalStrengthTraining
        case "hiit": return .highIntensityIntervalTraining
        case "conditioning": return .crossTraining
        case "functional": return .functionalStrengthTraining
        case "isohiit": return .highIntensityIntervalTraining
        case "groundflow": return .flexibility
        default: return .functionalStrengthTraining
        }
    }

    // MARK: - Plugin Methods

    @objc func isAvailable(_ call: CAPPluginCall) {
        let available = HKHealthStore.isHealthDataAvailable()
        NSLog("HealthKitPlugin: isAvailable = \(available)")
        call.resolve(["available": available])
    }

    @objc func checkAuthorizationStatus(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["status": "unavailable"])
            return
        }
        // authorizationStatus is a synchronous request to the Health service,
        // which can take minutes to answer on a freshly booted device. Ask it
        // off the shared bridge queue; if it doesn't answer in time, report
        // "unknown" (the app then shows Health as not connected, with Connect).
        PluginCallAnswer.answer(call, on: healthQueue, fallback: ["status": "unknown"]) { [weak self] in
            guard let self = self else { return ["status": "unknown"] }
            // Check a WRITE type — read types always return .sharingDenied on iOS
            // regardless of whether the user has been asked or not.
            switch self.healthStore.authorizationStatus(for: HKObjectType.workoutType()) {
            case .notDetermined: return ["status": "not_determined"]
            case .sharingDenied: return ["status": "denied"]
            case .sharingAuthorized: return ["status": "authorized"]
            @unknown default: return ["status": "unknown"]
            }
        }
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["granted": false])
            return
        }

        let writeTypes: Set<HKSampleType> = [
            HKObjectType.workoutType(),
            HKQuantityType(.activeEnergyBurned),
        ]

        // Only what the phone reads: body weight for calorie estimates and
        // date of birth for the age band. Live heart rate comes from the
        // Watch over WatchConnectivity, not from HealthKit on the phone.
        let readTypes: Set<HKObjectType> = [
            HKQuantityType(.bodyMass),
            HKCharacteristicType(.dateOfBirth),
        ]

        healthStore.requestAuthorization(toShare: writeTypes, read: readTypes) { [weak self] success, error in
            if let error = error {
                NSLog("HealthKit authorization error: \(error.localizedDescription)")
            }
            // `success` only means the request was handled, not that the user
            // allowed anything. Report whether saving workouts is allowed.
            guard success, let self = self else {
                call.resolve(["granted": false])
                return
            }
            let status = self.healthStore.authorizationStatus(for: HKObjectType.workoutType())
            call.resolve(["granted": status == .sharingAuthorized])
        }
    }

    @objc func startWorkout(_ call: CAPPluginCall) {
        guard let type = call.getString("type") else {
            call.reject("Missing workout type")
            return
        }

        activeWorkoutType = mapWorkoutType(type)
        activeWorkoutTypeString = type
        activeSessionStart = Date()
        setWatchOwnsSession(false)

        // Start Live Activity (iOS 16.2+, Pro only)
        let isPro = call.getBool("isPro") ?? false
        if #available(iOS 16.2, *), isPro {
            startLiveActivity(
                workoutType: type,
                exerciseName: call.getString("exerciseName") ?? "",
                remaining: call.getInt("remaining") ?? 0,
                phase: call.getString("phase") ?? "warmup",
                exerciseIndex: call.getInt("exerciseIndex") ?? 0,
                exerciseCount: call.getInt("exerciseCount") ?? 0
            )
        }

        call.resolve(["sessionId": UUID().uuidString])
    }

    @objc func endWorkout(_ call: CAPPluginCall) {
        // End Live Activity
        if #available(iOS 16.2, *) {
            endLiveActivity()
        }

        // After the app was killed mid-workout, JS resumes the workout and
        // passes its own start time (ms since 1970).
        let resumedStart = call.getDouble("startedAt").map { Date(timeIntervalSince1970: $0 / 1000) }
        guard let startDate = activeSessionStart ?? resumedStart else {
            call.resolve(["success": false, "reason": "no active session"])
            return
        }

        if watchOwnsSession {
            activeSessionStart = nil
            setWatchOwnsSession(false)
            call.resolve(["success": true, "savedBy": "watch"])
            return
        }

        guard HKHealthStore.isHealthDataAvailable() else {
            activeSessionStart = nil
            call.resolve(["success": false, "reason": "HealthKit unavailable"])
            return
        }

        let endDate = Date()
        let duration = endDate.timeIntervalSince(startDate)

        // Calorie estimation: MET * weight_kg * duration_hours
        let weightKg = call.getDouble("weightKg") ?? 70.0
        let met = HealthKitPlugin.metValues[activeWorkoutTypeString] ?? 5.0
        let durationHours = duration / 3600.0
        let totalEnergy = met * weightKg * durationHours
        let energyBurned = HKQuantity(unit: .kilocalorie(), doubleValue: totalEnergy)

        let exerciseCount = call.getInt("exerciseCount") ?? 0

        var metadata: [String: Any] = [
            HKMetadataKeyIndoorWorkout: true,
            "SimpleWorkoutGenType": activeWorkoutTypeString,
        ]
        if exerciseCount > 0 {
            metadata["SimpleWorkoutGenExerciseCount"] = exerciseCount
        }

        // HKWorkoutBuilder replaces the HKWorkout initializer deprecated in
        // iOS 17, and saves the calorie estimate as a real active-energy
        // sample attached to the workout.
        let config = HKWorkoutConfiguration()
        config.activityType = activeWorkoutType
        config.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: healthStore, configuration: config, device: .local())
        let energySample = HKQuantitySample(
            type: HKQuantityType(.activeEnergyBurned),
            quantity: energyBurned,
            start: startDate,
            end: endDate
        )

        let finish: (Bool, Error?) -> Void = { [weak self] success, error in
            if let error = error {
                NSLog("HealthKit save error: \(error.localizedDescription)")
            }
            self?.activeSessionStart = nil
            call.resolve(["success": success])
        }

        builder.beginCollection(withStart: startDate) { ok, error in
            guard ok else { return finish(false, error) }
            builder.add([energySample]) { _, error in
                if let error = error {
                    // Saving the workout matters more than the calorie sample.
                    NSLog("HealthKit energy sample error: \(error.localizedDescription)")
                }
                builder.addMetadata(metadata) { _, error in
                    if let error = error {
                        NSLog("HealthKit metadata error: \(error.localizedDescription)")
                    }
                    builder.endCollection(withEnd: endDate) { ok, error in
                        guard ok else { return finish(false, error) }
                        builder.finishWorkout { workout, error in
                            finish(workout != nil, error)
                        }
                    }
                }
            }
        }
    }

    @objc func discardWorkout(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            endLiveActivity()
        }
        activeSessionStart = nil
        setWatchOwnsSession(false)
        call.resolve(["success": true])
    }

    @objc func getBodyWeight(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["available": false])
            return
        }

        let bodyMassType = HKQuantityType(.bodyMass)
        let sortDescriptor = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
        let query = HKSampleQuery(
            sampleType: bodyMassType,
            predicate: nil,
            limit: 1,
            sortDescriptors: [sortDescriptor]
        ) { _, results, error in
            if let error = error {
                NSLog("HealthKit body weight query error: \(error.localizedDescription)")
                call.resolve(["available": false])
                return
            }

            guard let sample = results?.first as? HKQuantitySample else {
                call.resolve(["available": false])
                return
            }

            let kg = sample.quantity.doubleValue(for: .gramUnit(with: .kilo))
            call.resolve([
                "available": true,
                "weightKg": kg,
                "date": ISO8601DateFormatter().string(from: sample.startDate),
            ])
        }

        healthStore.execute(query)
    }

    @objc func getDateOfBirth(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["available": false])
            return
        }
        // dateOfBirthComponents is also a synchronous request to the Health
        // service: same treatment as checkAuthorizationStatus.
        PluginCallAnswer.answer(call, on: healthQueue, fallback: ["available": false]) { [weak self] in
            guard let self = self, let dob = try? self.healthStore.dateOfBirthComponents() else {
                return ["available": false]
            }
            let calendar = Calendar.current
            guard let birth = calendar.date(from: dob),
                  let age = calendar.dateComponents([.year], from: birth, to: Date()).year else {
                return ["available": false]
            }
            return ["available": true, "age": age, "year": dob.year ?? 0]
        }
    }

    // MARK: - Live Activity (iOS 16.1+)

    @available(iOS 16.2, *)
    private func startLiveActivity(
        workoutType: String,
        exerciseName: String,
        remaining: Int,
        phase: String,
        exerciseIndex: Int,
        exerciseCount: Int
    ) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            NSLog("Live Activities not enabled")
            return
        }

        let attributes = WorkoutActivityAttributes(workoutType: workoutType)
        let state = WorkoutActivityAttributes.ContentState(
            exerciseName: exerciseName,
            phase: phase,
            remaining: remaining,
            elapsed: 0,
            exerciseIndex: exerciseIndex,
            exerciseCount: exerciseCount,
            countdownDate: Date().addingTimeInterval(TimeInterval(max(remaining, 0))),
            paused: false
        )

        do {
            let content = ActivityContent(
                state: state,
                staleDate: Date().addingTimeInterval(TimeInterval(max(remaining, 0)) + Self.liveActivityStaleGrace)
            )
            let activity = try Activity.request(
                attributes: attributes,
                content: content,
                pushType: nil
            )
            currentActivityRef = activity
        } catch {
            NSLog("Failed to start Live Activity: \(error.localizedDescription)")
        }
    }

    @objc func updateLiveActivity(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["updated": false])
            return
        }
        _updateLiveActivity(
            exerciseName: call.getString("exerciseName") ?? "",
            remaining: call.getInt("remaining") ?? 0,
            phase: call.getString("phase") ?? "work",
            elapsed: call.getInt("elapsed") ?? 0,
            exerciseIndex: call.getInt("exerciseIndex") ?? 0,
            exerciseCount: call.getInt("exerciseCount") ?? 0,
            paused: call.getBool("paused") ?? false
        )
        call.resolve(["updated": true])
    }

    @available(iOS 16.2, *)
    private func _updateLiveActivity(
        exerciseName: String,
        remaining: Int,
        phase: String,
        elapsed: Int,
        exerciseIndex: Int,
        exerciseCount: Int,
        paused: Bool
    ) {
        guard let activity = currentActivityRef as? Activity<WorkoutActivityAttributes> else { return }
        let left = TimeInterval(max(remaining, 0))

        let state = WorkoutActivityAttributes.ContentState(
            exerciseName: exerciseName,
            phase: phase,
            remaining: remaining,
            elapsed: elapsed,
            exerciseIndex: exerciseIndex,
            exerciseCount: exerciseCount,
            countdownDate: Date().addingTimeInterval(left),
            paused: paused
        )
        // While paused nothing counts down, so the content can't go stale.
        let stale: Date? = paused ? nil : Date().addingTimeInterval(left + Self.liveActivityStaleGrace)

        Task {
            await activity.update(ActivityContent(state: state, staleDate: stale))
        }
    }

    @available(iOS 16.2, *)
    private func endLiveActivity() {
        guard let activity = currentActivityRef as? Activity<WorkoutActivityAttributes> else { return }

        Task {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        currentActivityRef = nil
    }
}
