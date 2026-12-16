import ActivityKit
import SwiftUI
import WidgetKit

// MARK: - Activity Attributes (must match App target definition in HealthKitPlugin.swift)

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

// MARK: - Lock Screen / Dynamic Island Widget

struct SimpleWorkoutGenLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            // Lock Screen Banner
            lockScreenView(context: context)
        } dynamicIsland: { context in
            DynamicIsland {
                // Expanded
                DynamicIslandExpandedRegion(.leading) {
                    Label(phaseLabel(context.state.phase), systemImage: phaseIcon(context.state.phase))
                        .font(.caption)
                        .foregroundStyle(phaseColor(context.state.phase))
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(context.state.exerciseIndex + 1)/\(context.state.exerciseCount)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 4) {
                        Text(context.state.exerciseName)
                            .font(.headline)
                            .lineLimit(1)
                        countdownText(context.state)
                            .font(.system(size: 32, weight: .bold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(phaseColor(context.state.phase))
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(typeTag(context.attributes.workoutType))
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            } compactLeading: {
                // Compact leading: phase icon
                Image(systemName: phaseIcon(context.state.phase))
                    .foregroundStyle(phaseColor(context.state.phase))
            } compactTrailing: {
                // Compact trailing: countdown
                countdownText(context.state)
                    .monospacedDigit()
                    .font(.caption)
                    .frame(width: 44)
            } minimal: {
                // Minimal: just the countdown
                countdownText(context.state)
                    .monospacedDigit()
                    .font(.caption)
            }
        }
    }

    // MARK: - Lock Screen View

    @ViewBuilder
    private func lockScreenView(context: ActivityViewContext<WorkoutActivityAttributes>) -> some View {
        HStack(spacing: 16) {
            // Phase indicator
            VStack(alignment: .leading, spacing: 4) {
                Label(phaseLabel(context.state.phase), systemImage: phaseIcon(context.state.phase))
                    .font(.caption)
                    .foregroundStyle(phaseColor(context.state.phase))

                Text(context.state.exerciseName)
                    .font(.headline)
                    .lineLimit(2)

                Text("\(context.state.exerciseIndex + 1) of \(context.state.exerciseCount)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // Timer countdown
            VStack(spacing: 2) {
                countdownText(context.state)
                    .font(.system(size: 36, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(phaseColor(context.state.phase))

                Text(typeTag(context.attributes.workoutType))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .padding()
        .activityBackgroundTint(.black.opacity(0.8))
    }

    // MARK: - Helpers

    // Date()...countdownDate traps when the date has passed (the app was
    // suspended or killed and no update arrived), so clamp the end. While
    // paused show the frozen time instead of a running countdown.
    private func countdownText(_ state: WorkoutActivityAttributes.ContentState) -> Text {
        if state.paused == true {
            let left = max(state.remaining, 0)
            return Text(String(format: "%d:%02d", left / 60, left % 60))
        }
        let now = Date()
        return Text(timerInterval: now...max(now, state.countdownDate), countsDown: true)
    }

    private func phaseLabel(_ phase: String) -> String {
        switch phase {
        case "work": return "Working"
        case "rest": return "Rest"
        case "warmup": return "Warm-up"
        case "cooldown": return "Cooldown"
        default: return phase.capitalized
        }
    }

    // Matches App.generator.typeTag in js/app/generator/constants.js.
    private func typeTag(_ type: String) -> String {
        switch type {
        case "groundflow": return "MOBILITY GROUND FLOW"
        default: return type.uppercased()
        }
    }

    private func phaseIcon(_ phase: String) -> String {
        switch phase {
        case "work": return "flame.fill"
        case "rest": return "pause.circle.fill"
        case "warmup": return "sun.max.fill"
        case "cooldown": return "snowflake"
        default: return "figure.run"
        }
    }

    private func phaseColor(_ phase: String) -> Color {
        switch phase {
        case "work": return .green
        case "rest": return .blue
        case "warmup": return .orange
        case "cooldown": return .purple
        default: return .white
        }
    }
}
