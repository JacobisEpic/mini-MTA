import ActivityKit
import SwiftUI

@MainActor
final class TrainFollower: ObservableObject {
    typealias Train = Activity<TrainAttributes>

    @Published var input = ""
    @Published private(set) var link: TrainLink?
    @Published private(set) var preview: TrainPreview?
    @Published private(set) var notice: String?
    @Published private(set) var busy = false
    @Published private(set) var following = false
    @Published private(set) var registered = false

    private var current: Train?
    private var observation: [Task<Void, Never>] = []
    private var registration: Task<Void, Never>?
    private var registeredToken: String?
    private var latestToken: String?
    private var pending: TrainLink?
    private var lookup: Task<Void, Never>?

    func restore() {
        if let train = current {
            if train.activityState == .ended || train.activityState == .dismissed {
                finish(train)
            } else if !registered, let data = train.pushToken {
                register(data, for: train)
            }
            return
        }
        guard !busy, let train = Train.activities.first(where: {
            $0.activityState == .active || $0.activityState == .stale
        }), let restored = TrainLink(train.attributes.link) else { return }
        observe(train, link: restored)
    }

    func open(_ text: String) {
        guard let incoming = TrainLink(text) else {
            notice = "Paste a complete MiniMTA train link, including the service date."
            return
        }
        if following {
            if incoming.url != link?.url {
                pending = incoming
                notice = "Stop following this train to preview the new link."
            }
            return
        }
        lookup?.cancel()
        link = incoming
        input = incoming.url.absoluteString
        preview = nil
        notice = nil
        busy = true
        lookup = Task {
            do {
                let result = try await TrainService.preview(incoming)
                guard !Task.isCancelled else { return }
                preview = result
            } catch {
                guard !Task.isCancelled else { return }
                if case TrainService.Failure.unconfigured = error {
                    notice = "This build needs a Live Activity service URL. You can still open the map."
                } else {
                    notice = "Couldn’t check this train. Try again or open the map."
                }
            }
            busy = false
        }
    }

    func clear() {
        guard !following else { return }
        lookup?.cancel()
        busy = false
        input = ""
        link = nil
        preview = nil
        notice = nil
    }

    func start() {
        guard !following, !busy, let link, let preview else { return }
        guard preview.isFresh else {
            notice = "Refresh this train before starting."
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            notice = "Allow Live Activities for MiniMTA in Settings first."
            return
        }
        do {
            let attributes = TrainAttributes(route: link.route, link: link.url.absoluteString)
            let train = try Train.request(
                attributes: attributes,
                content: ActivityContent(state: preview.state, staleDate: preview.expiry),
                pushType: .token
            )
            observe(train, link: link)
        } catch {
            notice = "Couldn’t start a Live Activity. Check Settings and try again."
        }
    }

    private func sync(_ content: ActivityContent<TrainAttributes.ContentState>) {
        preview = TrainPreview(state: content.state,
                               staleDate: Int(content.staleDate?.timeIntervalSince1970 ?? 0))
    }

    private func observe(_ train: Train, link: TrainLink) {
        self.link = link
        current = train
        following = true
        notice = "Connecting Lock Screen updates…"
        sync(train.content)
        observation = [
            Task {
                for await token in train.pushTokenUpdates {
                    guard current?.id == train.id else { return }
                    register(token, for: train)
                }
            },
            Task {
                for await content in train.contentUpdates {
                    guard current?.id == train.id else { return }
                    sync(content)
                }
            },
            Task {
                for await state in train.activityStateUpdates {
                    guard current?.id == train.id else { return }
                    if state == .dismissed || state == .ended {
                        finish(train)
                        return
                    }
                }
            },
            Task {
                try? await Task.sleep(for: .seconds(20))
                if !Task.isCancelled, current?.id == train.id, !registered {
                    notice = "Lock Screen updates haven’t connected. Check your connection and retry."
                }
            }
        ]
        if let token = train.pushToken { register(token, for: train) }
    }

    func retry() {
        guard let train = current else { return }
        if let token = train.pushToken {
            register(token, for: train)
        } else {
            notice = "Waiting for Apple to supply a push token. If this persists, stop and start again."
        }
    }

    private func register(_ data: Data, for train: Train) {
        let token = data.map { String(format: "%02x", $0) }.joined()
        guard token != latestToken || (!registered && registration == nil) else { return }
        let previous = registeredToken
        latestToken = token
        registered = false
        registration?.cancel()
        registration = Task {
            defer { if latestToken == token { registration = nil } }
            for attempt in 0...2 {
                if attempt > 0 { try? await Task.sleep(for: .seconds(attempt * 5)) }
                guard !Task.isCancelled, current?.id == train.id else { return }
                do {
                    try await TrainService.subscribe(link: train.attributes.link, token: token,
                                                     previousToken: previous)
                    guard !Task.isCancelled, current?.id == train.id else { return }
                    registeredToken = token
                    registered = true
                    if pending == nil { notice = nil }
                    return
                } catch {
                    if !Task.isCancelled && attempt == 2 {
                        notice = "Couldn’t register updates. Retry to keep the Lock Screen current."
                    }
                }
            }
        }
    }

    func stop() {
        guard let train = current else { return }
        finish(train)
        Task { await train.end(nil, dismissalPolicy: .immediate) }
    }

    private func finish(_ train: Train) {
        guard current?.id == train.id else { return }
        observation.forEach { $0.cancel() }
        observation = []
        let tokens = Set([latestToken, registeredToken].compactMap { $0 })
        let inFlight = registration
        inFlight?.cancel()
        registration = nil
        current = nil
        latestToken = nil
        registeredToken = nil
        registered = false
        following = false
        clear()
        if let next = pending {
            pending = nil
            open(next.url.absoluteString)
        }
        Task {
            await inFlight?.value
            for token in tokens {
                do { try await TrainService.unsubscribe(token: token) }
                catch {
                    if !following && link == nil {
                        notice = "Stopped on this iPhone. Couldn’t confirm removal from the update service."
                    }
                }
            }
        }
    }
}
