import Foundation
import Capacitor
import WatchConnectivity
import MediaPlayer
import HealthKit

@objc(WatchConnectivityPlugin)
public class WatchConnectivityPlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    public let identifier = "WatchConnectivityPlugin"
    public let jsName = "WatchConnectivityPlugin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isWatchAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sendWorkoutState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sendCommand", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "launchWatchApp", returnType: CAPPluginReturnPromise),
    ]

    private var session: WCSession?
    private let healthStore = HKHealthStore()

    public override func load() {
        super.load()
        activateSession()
    }

    func activateSession() {
        guard WCSession.isSupported() else { return }
        session = WCSession.default
        session?.delegate = self
        session?.activate()
    }

    // MARK: - Plugin Methods

    @objc func isWatchAvailable(_ call: CAPPluginCall) {
        guard WCSession.isSupported(), let s = session else {
            call.resolve(["supported": false, "paired": false, "reachable": false, "installed": false])
            return
        }
        call.resolve([
            "supported": true,
            "paired": s.isPaired,
            "reachable": s.isReachable,
            "installed": s.isWatchAppInstalled,
        ])
    }

    @objc func sendWorkoutState(_ call: CAPPluginCall) {
        guard let s = session, s.activationState == .activated else {
            call.resolve(["sent": false])
            return
        }

        var state: [String: Any] = [:]
        if let v = call.getString("exerciseName") { state["exerciseName"] = v }
        if let v = call.getString("phase") { state["phase"] = v }
        if let v = call.getInt("remaining") { state["remaining"] = v }
        if let v = call.getString("section") { state["section"] = v }
        if let v = call.getString("nextExerciseName") { state["nextExerciseName"] = v }
        if let v = call.getInt("exerciseIndex") { state["exerciseIndex"] = v }
        if let v = call.getInt("exerciseCount") { state["exerciseCount"] = v }
        if let v = call.getInt("totalRemaining") { state["totalRemaining"] = v }
        if let v = call.getBool("isPaused") { state["isPaused"] = v }
        if let v = call.getString("workoutType") { state["workoutType"] = v }
        if let v = call.getInt("workSec") { state["workSec"] = v }
        if let v = call.getInt("restSec") { state["restSec"] = v }
        state["timestamp"] = Date().timeIntervalSince1970

        // Use applicationContext — latest-value-wins, works in background
        do {
            try s.updateApplicationContext(state)
        } catch {
            NSLog("WatchConnectivity: failed to update context: \(error.localizedDescription)")
        }

        // Also send via sendMessage for real-time delivery when reachable
        if s.isReachable {
            var msg = state
            msg["type"] = "stateUpdate"
            s.sendMessage(msg, replyHandler: nil) { _ in }
        }

        call.resolve(["sent": true])
    }

    @objc func sendCommand(_ call: CAPPluginCall) {
        guard let s = session, s.activationState == .activated else {
            call.resolve(["sent": false, "reason": "not activated"])
            return
        }

        let type = call.getString("type") ?? "unknown"
        let now = Date().timeIntervalSince1970
        // Every command carries its send time so the Watch can ignore one
        // that arrives late (it drops starts older than 30 seconds).
        var command: [String: Any] = ["type": type, "timestamp": now]
        if let data = call.getObject("data") {
            for (k, v) in data { command[k] = v }
        }

        let isEnd = type == "workoutEnd" || type == "workoutDiscard"
        if isEnd {
            // Replace the last workout state with "over", so a Watch that
            // missed the command (or opens later) never restarts it.
            do {
                try s.updateApplicationContext([
                    "active": false,
                    "ended": type == "workoutDiscard" ? "discarded" : "finished",
                    "timestamp": now,
                ])
            } catch {
                NSLog("WatchConnectivity: end context error: \(error.localizedDescription)")
            }
        }

        guard s.isReachable else {
            // Ending must still reach the Watch, late if need be; starting
            // late would start a workout nobody is doing, so it isn't queued.
            if isEnd && s.isPaired && s.isWatchAppInstalled {
                s.transferUserInfo(command)
                call.resolve(["sent": true, "fallback": "transferUserInfo"])
            } else {
                call.resolve(["sent": false, "reason": "not reachable"])
            }
            return
        }

        s.sendMessage(command, replyHandler: { reply in
            call.resolve(["sent": true, "reply": reply])
        }, errorHandler: { error in
            NSLog("WatchConnectivity: sendMessage error: \(error.localizedDescription)")
            if isEnd {
                s.transferUserInfo(command)
                call.resolve(["sent": true, "fallback": "transferUserInfo"])
            } else {
                call.resolve(["sent": false, "reason": error.localizedDescription])
            }
        })
    }

    @objc func launchWatchApp(_ call: CAPPluginCall) {
        guard let s = session, s.isPaired, s.isWatchAppInstalled, HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["launched": false])
            return
        }
        // Launches the Watch app in the background and hands it the workout
        // configuration (WKApplicationDelegate.handle(_:) on the Watch).
        let config = HKWorkoutConfiguration()
        config.activityType = WatchConnectivityPlugin.activityType(call.getString("type") ?? "")
        config.locationType = .indoor
        healthStore.startWatchApp(with: config) { success, error in
            if let error = error {
                NSLog("WatchConnectivity: startWatchApp error: \(error.localizedDescription)")
            }
            call.resolve(["launched": success])
        }
    }

    static func activityType(_ type: String) -> HKWorkoutActivityType {
        switch type {
        case "strength": return .traditionalStrengthTraining
        case "hiit", "isohiit": return .highIntensityIntervalTraining
        case "conditioning": return .crossTraining
        case "groundflow": return .flexibility
        default: return .functionalStrengthTraining
        }
    }

    // MARK: - WCSessionDelegate

    public func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if let error = error {
            NSLog("WatchConnectivity: activation failed: \(error.localizedDescription)")
        }
    }

    public func sessionDidBecomeInactive(_ session: WCSession) {}

    public func sessionDidDeactivate(_ session: WCSession) {
        // Re-activate after handoff
        session.activate()
    }

    public func sessionReachabilityDidChange(_ session: WCSession) {
        notifyListeners("watchReachability", data: [
            "reachable": session.isReachable,
        ])
    }

    public func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        handleIncomingMessage(message)
    }

    public func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        handleIncomingMessage(message)
        replyHandler(["received": true])
    }

    public func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        handleIncomingMessage(userInfo)
    }

    public func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        // Watch falls back to applicationContext for HR when reachability flaps.
        if let bpm = applicationContext["latestHeartRate"] as? Double {
            let timestamp = applicationContext["heartRateTimestamp"] as? Double ?? Date().timeIntervalSince1970
            notifyListeners("watchHeartRate", data: [
                "bpm": bpm,
                "timestamp": timestamp,
            ])
        }
    }

    private func handleIncomingMessage(_ message: [String: Any]) {
        guard let type = message["type"] as? String else { return }

        switch type {
        case "heartRate":
            let bpm = message["bpm"] as? Double ?? 0
            let timestamp = message["timestamp"] as? Double ?? Date().timeIntervalSince1970
            notifyListeners("watchHeartRate", data: [
                "bpm": bpm,
                "timestamp": timestamp,
            ])

        case "control":
            let action = message["action"] as? String ?? ""
            notifyListeners("watchControl", data: [
                "action": action,
            ])

        case "workoutSessionStarted":
            // Tell HealthKit plugin the watch owns this session
            notifyListeners("watchSessionOwnership", data: [
                "watchOwns": true,
            ])
            (bridge?.plugin(withName: "HealthKitPlugin") as? HealthKitPlugin)?.setWatchOwnsSession(true)

        case "musicControl":
            let action = message["action"] as? String ?? ""
            // MPMusicPlayerController is main-thread only; WatchConnectivity
            // delivers on a background queue.
            DispatchQueue.main.async {
                let player = MPMusicPlayerController.systemMusicPlayer
                switch action {
                case "play": player.play()
                case "pause": player.pause()
                case "next": player.skipToNextItem()
                case "previous": player.skipToPreviousItem()
                default: break
                }
            }
            notifyListeners("watchMusicControl", data: ["action": action])

        case "workoutSessionEnded":
            // The Watch has saved (or discarded) its workout. Ownership stays
            // with the Watch until the phone ends its side: clearing it here
            // made the phone save the same workout a second time.
            notifyListeners("watchSessionOwnership", data: [
                "watchOwns": false,
            ])

        default:
            notifyListeners("watchMessage", data: message as? [String: JSValue] ?? [:])
        }
    }
}
