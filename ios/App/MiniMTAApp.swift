import SwiftUI

@main
@MainActor
struct MiniMTAApp: App {
    @StateObject private var follower = TrainFollower()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            CompanionView(model: follower)
                .onOpenURL { url in
                    follower.restore()
                    follower.open(url.absoluteString)
                }
                .onChange(of: phase, initial: true) { _, phase in
                    if phase == .active { follower.restore() }
                }
        }
    }
}

@MainActor
private struct CompanionView: View {
    @ObservedObject var model: TrainFollower
    @FocusState private var editing: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack(spacing: 8) {
                    Image(systemName: "tram.fill")
                        .foregroundStyle(.white).padding(9)
                        .background(.blue, in: RoundedRectangle(cornerRadius: 12))
                    (Text("Mini") + Text("MTA").foregroundColor(.blue))
                        .font(.system(.title, design: .rounded, weight: .black))
                    Spacer()
                    Link(destination: model.link?.url ?? TrainLink.website) {
                        Label("Map", systemImage: "map.fill").font(.headline)
                    }
                }
                .padding(.bottom, 16)
                Text(model.following ? "Following this train" : "Watch my train")
                    .font(.system(.largeTitle, design: .rounded, weight: .bold))

                if let link = model.link {
                    TimelineView(.periodic(from: .now, by: 10)) { context in
                        VStack(alignment: .leading, spacing: 16) {
                            if let preview = model.preview {
                                RunCard(link: link, preview: preview, now: context.date)
                            }
                            if model.busy {
                                ProgressView("Checking the train…")
                            } else if model.following {
                                Button("Stop following", role: .destructive) { model.stop() }
                                    .buttonStyle(.bordered)
                                if !model.registered {
                                    Button("Retry connection") { model.retry() }
                                }
                            } else if let preview = model.preview, preview.isFresh {
                                Button { model.start() } label: {
                                    Label("Follow on Lock Screen", systemImage: "lock.iphone")
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.borderedProminent)
                            } else {
                                Button("Check again") { model.open(link.url.absoluteString) }
                                    .buttonStyle(.borderedProminent)
                            }
                        }
                    }
                    ShareLink(item: link.url) {
                        Label("Share train link", systemImage: "square.and.arrow.up")
                    }
                    if !model.following {
                        Button("Use another link") { model.clear() }
                    }
                } else {
                    Text("Open a train on the map and choose “This is my train”, or paste a link a friend shared.")
                        .foregroundStyle(.secondary)
                    TextField("Paste a MiniMTA link", text: $model.input)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.go)
                        .focused($editing)
                        .onSubmit(check)
                        .padding()
                        .background(Color(uiColor: .secondarySystemGroupedBackground),
                                    in: RoundedRectangle(cornerRadius: 16))
                    Button(action: check) {
                        Label("Preview train", systemImage: "tram.fill").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(model.input.isEmpty)
                }
                if let notice = model.notice {
                    Text(notice)
                        .font(.callout)
                        .padding()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(.blue.opacity(0.08), in: RoundedRectangle(cornerRadius: 15))
                }
                Divider()
                Label("MiniMTA follows the subway train. It can’t tell who’s aboard. No phone location is used.",
                      systemImage: "location.slash")
                    .font(.footnote).foregroundStyle(.secondary)
                Text("Anyone with the link can see the trip. Lock Screen updates may be visible to others.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            .frame(maxWidth: 540, alignment: .leading)
            .padding(22)
        }
        .controlSize(.large)
        .background(Color(uiColor: .systemGroupedBackground).ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
    }

    private func check() {
        editing = false
        model.open(model.input)
    }
}

private struct RunCard: View {
    let link: TrainLink
    let preview: TrainPreview
    let now: Date

    private var state: TrainAttributes.ContentState { preview.state }

    private var status: String? {
        switch state.status {
        case "arrived": return "At the meetup station"
        case "ended": return "Trip ended"
        case "expired": return "Tracking expired"
        case "missing": return "Train missing from the feed"
        case "ambiguous": return "Can’t confirm this exact train"
        case "active" where now < preview.expiry: return nil
        default: return "Waiting for fresh updates"
        }
    }

    private var badgeColor: Color {
        switch link.route {
        case "1", "2", "3": return .red
        case "4", "5", "6", "6X", "G": return .green
        case "7", "7X": return .purple
        case "A", "C", "E": return .blue
        case "B", "D", "F", "FX", "M": return .orange
        case "N", "Q", "R", "W": return .yellow
        case "J", "Z": return .brown
        default: return .gray
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Text(["GS", "FS", "H"].contains(link.route) ? "S" : link.route)
                    .font(.title2.weight(.black))
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .foregroundStyle(badgeColor == .yellow ? Color.black : Color.white)
                    .frame(width: 44, height: 44)
                    .background(badgeColor, in: Circle())
                VStack(alignment: .leading, spacing: 3) {
                    Text(status ?? "To " + state.head).font(.headline)
                    if status == nil && !state.direction.isEmpty {
                        Text(state.direction).foregroundStyle(.secondary)
                    }
                }
            }
            if status == nil {
                Divider()
                Text(state.meetup == nil ? "Next stop" : "Meetup").font(.subheadline.bold())
                Text(state.meetup ?? state.next ?? "Stop unavailable")
                    .font(.system(.title2, design: .rounded, weight: .bold))
                if let seconds = state.eta, Double(seconds) >= now.timeIntervalSince1970 {
                    let eta = Date(timeIntervalSince1970: Double(seconds))
                    HStack(spacing: 4) {
                        Text("Estimated")
                        Text(eta, style: .time)
                            .monospacedDigit()
                            .environment(\.timeZone, TimeZone(identifier: "America/New_York")!)
                        Text("ET")
                    }
                } else {
                    Text("Waiting for an updated ETA")
                }
                if let next = state.next, state.meetup != nil {
                    Text("Next · " + next).font(.subheadline)
                }
                HStack(spacing: 4) {
                    Text("MTA update")
                    Text(Date(timeIntervalSince1970: Double(state.updated)), style: .relative)
                    Text("ago")
                }
                .font(.caption).foregroundStyle(.secondary)
            } else if let meetup = state.meetup {
                Text(meetup)
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(uiColor: .secondarySystemGroupedBackground),
                    in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}
