import ActivityKit
import Foundation
import SwiftUI
import WidgetKit

@main
struct TrainWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TrainAttributes.self) { context in
            let train = TrainDisplay(context)
            TrainCard(train: train)
                .activityBackgroundTint(Color(red: 0.05, green: 0.10, blue: 0.19))
                .activitySystemActionForegroundColor(.white)
                .widgetURL(train.link)
        } dynamicIsland: { context in
            let train = TrainDisplay(context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        RouteBadge(train: train, size: 31)
                        Text("MiniMTA").font(.caption.bold())
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Arrival(train: train)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(train.title).font(.headline).lineLimit(1)
                        Journey(train: train)
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                RouteBadge(train: train, size: 20)
            } compactTrailing: {
                if let time = train.eta {
                    Text(time)
                        .font(.caption2.bold().monospacedDigit())
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .accessibilityLabel("Estimated arrival \(time) Eastern")
                } else {
                    StatusIcon(train: train)
                }
            } minimal: {
                if train.active {
                    RouteBadge(train: train, size: 20)
                } else {
                    StatusIcon(train: train)
                }
            }
            .widgetURL(train.link)
            .keylineTint(train.active ? train.color : .gray)
        }
    }
}

// The widget receives observations. Local time passing is never an arrival event.
private struct TrainDisplay {
    let state: TrainAttributes.ContentState
    let route: String
    let link: URL?
    let status: String

    init(_ context: ActivityViewContext<TrainAttributes>) {
        state = context.state
        let code = context.attributes.route
        route = ["GS", "FS", "H"].contains(code) ? "S" : code
        status = context.isStale && context.state.status == "active" ? "stale" : context.state.status
        // Preserve escaping and duplicate detection in the companion app's parser.
        if let query = URLComponents(string: context.attributes.link)?.percentEncodedQuery {
            link = URL(string: "minimta://watch?" + query)
        } else {
            link = nil
        }
    }

    var active: Bool { status == "active" }
    var complete: Bool { status == "ended" || status == "arrived" }

    var color: Color {
        switch route.first {
        case "1", "2", "3": return Color(red: 0.90, green: 0.11, blue: 0.21)
        case "4", "5", "6": return Color(red: 0, green: 0.53, blue: 0.29)
        case "7": return Color(red: 0.65, green: 0.19, blue: 0.71)
        case "A", "C", "E": return Color(red: 0.04, green: 0.36, blue: 0.87)
        case "B", "D", "F", "M": return Color(red: 1, green: 0.44, blue: 0.1)
        case "N", "Q", "R", "W": return Color(red: 1, green: 0.75, blue: 0)
        case "J", "Z": return Color(red: 0.56, green: 0.31, blue: 0.16)
        case "G": return Color(red: 0.59, green: 0.81, blue: 0.25)
        case "L": return Color(red: 0.65, green: 0.69, blue: 0.74)
        default: return Color(red: 0.32, green: 0.38, blue: 0.46)
        }
    }

    var title: String {
        switch status {
        case "active": return state.head.isEmpty ? "Watching train" : "To " + state.head
        case "arrived": return "Train at " + (state.meetup ?? "meetup")
        case "ended": return "Trip ended"
        case "expired": return "Watch expired"
        case "ambiguous": return "Can’t confirm this train"
        case "missing": return "Train missing from feed"
        default: return "Updates are stale"
        }
    }

    // Use the service's time zone even if the recipient is outside New York.
    private func clock(_ seconds: Int) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "America/New_York")
        formatter.dateFormat = "h:mm a"
        return formatter.string(from: Date(timeIntervalSince1970: TimeInterval(seconds)))
    }

    var eta: String? {
        guard active, let value = state.eta, value > 0 else { return nil }
        return clock(value)
    }

    var caption: String {
        var parts: [String] = []
        if active {
            if !state.direction.isEmpty { parts.append(state.direction) }
            if let n = state.stops, n > 0 {
                parts.append(n == 1 ? "1 stop" : "\(n) stops")
            }
        }
        if state.updated > 0 { parts.append("Updated \(clock(state.updated)) ET") }
        return parts.joined(separator: " · ")
    }
}

private struct RouteBadge: View {
    let train: TrainDisplay
    let size: CGFloat

    var body: some View {
        Text(train.route)
            .font(.system(size: size * 0.61, weight: .heavy, design: .rounded))
            .minimumScaleFactor(0.52)
            .lineLimit(1)
            .foregroundStyle("BDFMNQRWGL".contains(String(train.route.prefix(1))) ? Color.black : Color.white)
            .frame(width: size * 0.86)
            .frame(width: size, height: size)
            .background(train.color, in: Circle())
            .accessibilityLabel("Train \(train.route)")
    }
}

private struct StatusIcon: View {
    let train: TrainDisplay
    var body: some View {
        Image(systemName: train.complete ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
            .foregroundStyle(train.complete ? Color.mint : Color.orange)
            .accessibilityLabel(train.active ? "Arrival time unavailable" : train.title)
    }
}

private struct Arrival: View {
    let train: TrainDisplay
    var body: some View {
        if train.active {
            VStack(alignment: .trailing, spacing: 0) {
                Text(train.state.meetup == nil ? "NEXT · ET" : "MEET · ET")
                    .font(.caption2.bold())
                    .foregroundStyle(.white.opacity(0.78))
                Text(train.eta ?? "No ETA")
                    .font(.headline.monospacedDigit())
                    .accessibilityLabel(train.eta.map { "Estimated arrival \($0) Eastern" } ?? "No ETA")
            }
            .lineLimit(1)
        } else {
            StatusIcon(train: train)
        }
    }
}

private struct TrainCard: View {
    let train: TrainDisplay

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 10) {
                RouteBadge(train: train, size: 37)
                VStack(alignment: .leading, spacing: 2) {
                    Text("MiniMTA").font(.caption.bold()).foregroundStyle(.white.opacity(0.8))
                    Text(train.title).font(.headline).lineLimit(1)
                }
                Spacer(minLength: 0)
                Arrival(train: train).layoutPriority(1)
            }
            Journey(train: train)
        }
        .fontDesign(.rounded)
        .foregroundStyle(.white)
        .padding(.horizontal, 15)
        .padding(.vertical, 11)
    }
}

private struct Journey: View {
    let train: TrainDisplay

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if train.active {
                let meet = train.state.meetup
                let next = train.state.next
                if let next, next != meet {
                    call("Next", station: next, isMeet: false)
                }
                if let meet {
                    call(next == meet ? "Meet next" : "Meet", station: meet, isMeet: true)
                }
            } else if !train.complete && train.status != "expired" {
                Text("Tap to check this train again.")
                    .font(.subheadline)
            }
            Text(train.caption)
                .font(.caption2)
                .foregroundStyle(.white.opacity(0.76))
                .padding(.top, 1)
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func call(_ label: String, station: String, isMeet: Bool) -> some View {
        HStack(spacing: 7) {
            Circle()
                .fill(isMeet ? Color.mint : Color.white)
                .frame(width: 8, height: 8)
                .accessibilityHidden(true)
            Text(label).font(.caption.bold()).foregroundStyle(.white.opacity(0.78))
            Text(station).font(.subheadline.weight(.semibold))
        }
    }
}
