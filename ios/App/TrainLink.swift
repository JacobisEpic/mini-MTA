import Foundation

struct TrainLink {
    static let website = URL(string: "https://jacobisepic.github.io/mini-MTA/")!
    let url: URL
    let route: String

    init?(_ text: String) {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard raw.utf8.count <= 8192,
              let input = URL(string: raw, encodingInvalidCharacters: false),
              let parts = URLComponents(url: input, resolvingAgainstBaseURL: false),
              parts.user == nil, parts.password == nil, parts.port == nil,
              parts.fragment == nil, let query = parts.percentEncodedQuery else { return nil }

        switch (parts.scheme?.lowercased(), parts.host?.lowercased(), parts.percentEncodedPath) {
        case ("https", "jacobisepic.github.io", "/mini-MTA/"), ("minimta", "watch", ""):
            break
        default:
            return nil
        }

        // Match URLSearchParams: literal + is a space, %2B is a plus. Preserve
        // the original escape sequences when handing the query back to the web.
        func decode(_ value: Substring) -> String? {
            String(value).replacingOccurrences(of: "+", with: " ").removingPercentEncoding
        }
        var fields: [String: String] = [:]
        for pair in query.split(separator: "&", omittingEmptySubsequences: false) {
            let pieces = pair.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
            guard pieces.count == 2, let key = decode(pieces[0]), let value = decode(pieces[1]),
                  ["watch", "date", "route", "meet"].contains(key), fields[key] == nil else { return nil }
            fields[key] = value
        }
        func validCode(_ value: String) -> Bool {
            value.utf8.allSatisfy { byte in
                (48...57).contains(byte) || (65...90).contains(byte) || (97...122).contains(byte)
                    || [45, 46, 95].contains(byte)
            }
        }
        let meetup = fields["meet"] ?? ""
        guard let id = fields["watch"], !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              id.utf16.count <= 512, id.rangeOfCharacter(from: .controlCharacters) == nil,
              !id.contains("\u{FFFD}"),
              let route = fields["route"], (1...32).contains(route.utf8.count), validCode(route),
              (fields["meet"] == nil || !meetup.isEmpty), meetup.utf8.count <= 64, validCode(meetup),
              let date = fields["date"], date.first != "0", date.utf8.count == 8,
              date.utf8.allSatisfy({ (48...57).contains($0) }) else { return nil }
        let calendar = Calendar(identifier: .gregorian)
        let day = DateComponents(year: Int(date.prefix(4)),
                                 month: Int(date.dropFirst(4).prefix(2)),
                                 day: Int(date.suffix(2)))
        guard day.isValidDate(in: calendar), let url = URL(string: Self.website.absoluteString + "?" + query)
        else { return nil }
        self.url = url
        self.route = route
    }
}

struct TrainPreview: Decodable {
    let state: TrainAttributes.ContentState
    let staleDate: Int

    var expiry: Date { Date(timeIntervalSince1970: TimeInterval(staleDate)) }
    var isFresh: Bool { state.status == "active" && expiry > Date() }
}

// Requests carry an ActivityKit push token, so cookies, redirects and disk
// caching are unnecessary. Only the signed app's configuration chooses a host.
private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum TrainService {
    enum Failure: Error { case unconfigured, unavailable }

    private static let session: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.urlCache = nil
        settings.timeoutIntervalForRequest = 15
        settings.timeoutIntervalForResource = 20
        return URLSession(configuration: settings, delegate: NoRedirect(), delegateQueue: nil)
    }()

    private static func post(_ endpoint: String, _ body: [String: String]) async throws -> Data {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "MiniMTAServiceURL") as? String,
              let base = URL(string: raw, encodingInvalidCharacters: false),
              base.scheme == "https", let host = base.host, !host.isEmpty,
              base.user == nil, base.password == nil, base.query == nil, base.fragment == nil
        else { throw Failure.unconfigured }
        var request = URLRequest(url: base.appending(path: "v1").appending(path: endpoint))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw Failure.unavailable }
        return data
    }

    static func preview(_ link: TrainLink) async throws -> TrainPreview {
        let data = try await post("preview", ["link": link.url.absoluteString])
        return try JSONDecoder().decode(TrainPreview.self, from: data)
    }

    static func subscribe(link: String, token: String, previousToken: String?) async throws {
        var body = ["link": link, "token": token]
        if previousToken != token { body["previousToken"] = previousToken }
        _ = try await post("subscribe", body)
    }

    static func unsubscribe(token: String) async throws {
        _ = try await post("unsubscribe", ["token": token])
    }
}
