import SwiftUI

@main
struct ChupLuuApp: App {
    @StateObject private var settings = AppSettings()
    @StateObject private var recent = RecentStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(settings)
                .environmentObject(recent)
        }
    }
}
