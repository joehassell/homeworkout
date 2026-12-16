import SwiftUI
import WatchKit
import HealthKit

@main
struct HomeWorkoutWatchApp: App {
    @WKApplicationDelegateAdaptor(WatchAppDelegate.self) private var appDelegate
    @ObservedObject private var manager = WorkoutSessionManager.shared

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(manager)
        }
    }
}

/// Handles the two ways watchOS starts this app for a workout.
final class WatchAppDelegate: NSObject, WKApplicationDelegate {
    /// The iPhone started a workout and launched this app
    /// (HKHealthStore.startWatchApp on the phone).
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        Task { @MainActor in
            WorkoutSessionManager.shared.startFromPhone(configuration: workoutConfiguration)
        }
    }

    /// The app quit or crashed mid-workout and watchOS relaunched it.
    func handleActiveWorkoutRecovery() {
        Task { @MainActor in
            WorkoutSessionManager.shared.recoverActiveWorkout()
        }
    }
}
