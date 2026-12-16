import Foundation
import Capacitor

/// Capacitor runs every plugin call on one shared serial "bridge" queue, so a
/// plugin method that blocks stalls every other plugin call queued behind it.
/// Some system APIs answer through a synchronous request to a system service
/// (HealthKit's authorizationStatus, MPMusicPlayerController's state), and
/// those services can take minutes to answer, for example on a freshly booted
/// device or simulator. Run such work on the plugin's own serial queue and
/// answer JS with a safe fallback if the service hasn't answered in time.
enum PluginCallAnswer {
    static let timeout: TimeInterval = 2

    /// Runs `work` on `queue` and resolves `call` with its result, or with
    /// `fallback` after `timeout` seconds, whichever comes first. The call is
    /// resolved exactly once.
    static func answer(_ call: CAPPluginCall, on queue: DispatchQueue,
                       fallback: [String: Any],
                       _ work: @escaping () -> [String: Any]) {
        let once = ResolveOnce(call)
        queue.async { once.resolve(work()) }
        DispatchQueue.global().asyncAfter(deadline: .now() + timeout) {
            once.resolve(fallback)
        }
    }

    /// Resolves a plugin call exactly once, whichever answer comes first.
    private final class ResolveOnce {
        private let call: CAPPluginCall
        private let lock = NSLock()
        private var done = false
        init(_ call: CAPPluginCall) { self.call = call }
        func resolve(_ data: [String: Any]) {
            lock.lock()
            let first = !done
            done = true
            lock.unlock()
            if first { call.resolve(data) }
        }
    }
}
