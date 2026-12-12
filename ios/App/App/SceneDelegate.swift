import UIKit
import Capacitor
import AVFoundation

/// UIScene lifecycle entry point. iOS 27 terminates apps built with the
/// iOS 27 SDK that don't adopt scenes, so the window (Main.storyboard ->
/// BridgeViewController) is now created per scene via Info.plist's
/// UIApplicationSceneManifest, and URL / universal-link events arrive here.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // The storyboard named by UISceneStoryboardFile sets up `window`.
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        do {
            try AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        } catch {}
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
        // Re-arm audio session in case the OS tore it down for an interruption.
        do {
            try AVAudioSession.sharedInstance().setActive(true)
        } catch {}
    }
}
