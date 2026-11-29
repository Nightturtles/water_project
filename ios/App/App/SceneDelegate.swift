import UIKit
import Capacitor

// The app's one window scene. Apps built with the iOS 27 SDK must use the
// UIKit scene life cycle: without a scene manifest in Info.plist and a scene
// delegate, the app stops at launch ("UIScene life cycle is required for apps
// built with this SDK").
//
// The scene manifest names Main.storyboard, so UIKit creates the window and
// its CafelyticViewController and assigns the window below before
// scene(_:willConnectTo:) runs.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // Theme the host window so the blank frame between full-page navigations
        // shows the app background (not black) behind the non-opaque WebView, and
        // seed the interface style from the persisted in-app theme so the first
        // navigation after launch matches the app (not the iOS system) appearance.
        // See CafelyticViewController for the full anti-flash rationale.
        window?.overrideUserInterfaceStyle = cafelyticInterfaceStyle(
            for: UserDefaults.standard.string(forKey: cafelyticThemeKey))
        window?.backgroundColor = .cafelyticBackground

        // Hands a link that launched the app (the cafelytic:// sign-in callback)
        // to Capacitor once its plugins have loaded.
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    // A link opened while the app is running. Keep these two calls: the App
    // plugin's appUrlOpen event, which the sign-in callback in
    // src/lib/capacitor-bootstrap.ts listens for, is fed from them.
    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
