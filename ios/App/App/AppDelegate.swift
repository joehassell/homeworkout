import UIKit
import Capacitor
import AVFoundation
import WatchConnectivity

@main
class AppDelegate: UIResponder, UIApplicationDelegate {

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Configure audio session so countdown beeps and voice cues play through the
        // silent switch while the app is in the foreground. SimpleWorkoutGen has no
        // persistent audio feature, so .playback with .mixWithOthers lets the user
        // keep their music going underneath.
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
        } catch {
            // Non-fatal: web audio still works, it just dies on silent / lock.
            NSLog("SimpleWorkoutGen: AVAudioSession configuration failed: \(error)")
        }

        // WatchConnectivity is activated by WatchConnectivityPlugin.load()
        // which also sets the delegate — activating here without a delegate
        // would silently drop early messages.

        return true
    }

    // MARK: - UIScene lifecycle (required for iOS 27 SDK builds)
    // Foreground/background and open-URL handling live in SceneDelegate.

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        config.storyboard = UIStoryboard(name: "Main", bundle: nil)
        return config
    }
}
