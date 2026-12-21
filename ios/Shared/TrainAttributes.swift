import ActivityKit
import Foundation

struct TrainAttributes: ActivityAttributes {
    let route: String
    let link: String

    // The server sends Unix seconds, including APNs content-state.
    struct ContentState: Codable, Hashable {
        let status: String
        let head: String
        let direction: String
        let next: String?
        let meetup: String?
        let eta: Int?
        let stops: Int?
        let updated: Int
    }
}
