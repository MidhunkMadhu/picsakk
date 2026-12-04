import Cocoa
import WebKit

// AppKit dims an inactive window's controls. Preserve their color cues while
// leaving mouse tracking, accessibility, and all actions with the native buttons.
final class InactiveWindowDot: NSView {
    let color: NSColor
    init(button: NSButton, color: NSColor) {
        self.color = color
        super.init(frame: button.bounds)
        autoresizingMask = [.width, .height]
        setAccessibilityElement(false)
        button.addSubview(self)
    }
    required init?(coder: NSCoder) { return nil }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func draw(_ dirtyRect: NSRect) {
        guard window?.isKeyWindow != true else { return }
        color.setFill()
        let diameter = min(12, min(bounds.width, bounds.height))
        NSBezierPath(ovalIn: NSRect(x: bounds.midX - diameter / 2, y: bounds.midY - diameter / 2,
                                    width: diameter, height: diameter)).fill()
    }
}

final class Studio: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply, NSWindowDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var entry: URL!
    private var minimizeAfterFullscreen = false
    private func showNativeControls(_ visible: Bool) {
        for type in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            window.standardWindowButton(type)?.isHidden = !visible
        }
    }
    func windowDidEnterFullScreen(_ notification: Notification) {
        showNativeControls(false)
        web.evaluateJavaScript("window.carouselFullScreen?.(true)")
    }
    func windowDidExitFullScreen(_ notification: Notification) {
        showNativeControls(true)
        web.evaluateJavaScript("window.carouselFullScreen?.(false)")
        if minimizeAfterFullscreen {
            minimizeAfterFullscreen = false
            window.miniaturize(nil)
        }
    }
    private var windowDots: [InactiveWindowDot] = []

    func windowDidBecomeKey(_ notification: Notification) { windowDots.forEach { $0.needsDisplay = true } }
    func windowDidResignKey(_ notification: Notification) { windowDots.forEach { $0.needsDisplay = true } }
    func window(_ window: NSWindow, willUseFullScreenPresentationOptions options: NSApplication.PresentationOptions) -> NSApplication.PresentationOptions {
        options.subtracting(.autoHideToolbar)
    }



    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit Picsakk", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let appItem = NSMenuItem()
        appItem.submenu = appMenu
        menu.addItem(appItem)
        let file = NSMenu(title: "File")
        file.addItem(withTitle: "New Project…", action: #selector(newProjectMenu), keyEquivalent: "n").target = self
        file.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let fileItem = NSMenuItem()
        fileItem.submenu = file
        menu.addItem(fileItem)
        let edit = NSMenu(title: "Edit")
        for (name, action, key) in [("Undo", "undo:", "z"), ("Redo", "redo:", "Z"), ("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: name, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let editItem = NSMenuItem()
        editItem.submenu = edit
        menu.addItem(editItem)
        NSApp.mainMenu = menu
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "studio")
        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.delegate = self
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.titleVisibility = .visible
        window.titlebarAppearsTransparent = false
        let lights: [(NSWindow.ButtonType, NSColor)] = [(.closeButton, .systemRed), (.miniaturizeButton, .systemYellow), (.zoomButton, .systemGreen)]
        for (type, color) in lights {
            if let button = window.standardWindowButton(type) {
                button.isHidden = false
                windowDots.append(InactiveWindowDot(button: button, color: color))
            }
        }
        window.title = "Picsakk"
        window.minSize = NSSize(width: 520, height: 480)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("Picsakk")
        if let screen = window.screen ?? NSScreen.main {
            let frame = window.constrainFrameRect(window.frame, to: screen)
            window.setFrame(frame, display: false)
        }
        window.makeKeyAndOrderFront(nil)
        entry = Bundle.main.url(forResource: "Studio", withExtension: "html")!
        web.loadFileURL(entry, allowingReadAccessTo: entry)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == entry ? .allow : .cancel)
    }
    private func brandURL(_ key: String) throws -> URL {
        guard UUID(uuidString: key) != nil,
              let data = UserDefaults.standard.data(forKey: "brand." + key) else {
            throw CocoaError(.fileReadNoSuchFile)
        }
        var stale = false
        let url = try URL(resolvingBookmarkData: data, options: [.withoutUI, .withoutMounting],
                          relativeTo: nil, bookmarkDataIsStale: &stale)
        guard FileManager.default.isReadableFile(atPath: url.path) else { throw CocoaError(.fileReadNoPermission) }
        if stale { try rememberBrand(url, key) }
        return url
    }
    private func rememberBrand(_ url: URL, _ key: String) throws {
        let data = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
        UserDefaults.standard.set(data, forKey: "brand." + key)
    }
    private func pickBrand(_ reply: @escaping (Any?, String?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.message = "Choose a PNG, JPEG, GIF, WebP or SVG image."
        panel.prompt = "Link image"
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let url = panel.url else { reply(false,nil); return }
            do {
                let key = UUID().uuidString
                let supported = ["png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg",
                                 "gif": "image/gif", "webp": "image/webp", "svg": "image/svg+xml"]
                guard let mime = supported[url.pathExtension.lowercased()] else {
                    throw NSError(domain: "Picsakk", code: 1, userInfo: [
                        NSLocalizedDescriptionKey: "Choose a PNG, JPEG, GIF, WebP or SVG image."
                    ])
                }
                try self.rememberBrand(url,key)
                let meta = try JSONSerialization.data(withJSONObject: ["ref":key,"name":url.lastPathComponent,"mime":mime])
                reply(String(decoding: meta, as: UTF8.self), nil)
            } catch { reply(nil,error.localizedDescription) }
        }
    }
    private var destination: URL?
    private var batchFolder: URL?
    private var partial: URL?
    private var target: URL?
    private var stream: FileHandle?
    private var mayClose = false

    @objc private func newProjectMenu() { web.evaluateJavaScript("window.carouselNewProject?.()") }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if mayClose { return true }
        web.callAsyncJavaScript("return await window.carouselFlush?.()", arguments: [:], in: nil, in: .page) { result in
            if case .success(let value) = result, (value as? Bool) == false { return }
            self.mayClose = true
            sender.performClose(nil)
        }
        return false
    }
    private func cleanName(_ value: Any?) throws -> String {
        guard let name = value as? String, !name.isEmpty, name != ".", name != "..",
              !name.contains("/"), !name.contains("\\"), !name.contains(":") else {
            throw CocoaError(.fileWriteInvalidFileName)
        }
        return name
    }
    private func unique(_ parent: URL, _ name: String, isDirectory: Bool) -> URL {
        var url = parent.appendingPathComponent(name)
        let base = isDirectory ? name : (name as NSString).deletingPathExtension
        let ext = isDirectory ? "" : "." + (name as NSString).pathExtension
        var n = 1
        while FileManager.default.fileExists(atPath: url.path) {
            url = parent.appendingPathComponent("\(base) (\(n))\(ext)")
            n += 1
        }
        return url
    }
    private func finishBatch() {
        try? stream?.close()
        if let file = partial { try? FileManager.default.removeItem(at: file) }
        if let folder = batchFolder, (try? FileManager.default.contentsOfDirectory(atPath: folder.path))?.isEmpty == true {
            try? FileManager.default.removeItem(at: folder)
        }
        stream = nil; target = nil; partial = nil; destination = nil; batchFolder = nil
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == entry,
              let args = message.body as? [String: Any], let action = args["action"] as? String else {
            replyHandler(nil, "Unknown editor request."); return
        }
        do {
            switch action {
            case "clipboardWrite":
                guard let text = args["text"] as? String else { throw CocoaError(.fileWriteUnknown) }
                let pasteboard = NSPasteboard.general
                pasteboard.clearContents()
                guard pasteboard.setString(text, forType: .string) else { throw CocoaError(.fileWriteUnknown) }
                replyHandler(true, nil)
            case "clipboardRead":
                replyHandler(NSPasteboard.general.string(forType: .string) ?? "", nil)
            case "brandPick": pickBrand(replyHandler)
            case "brandInfo": replyHandler((try? brandURL(args["ref"] as? String ?? "")) != nil,nil)
            case "brandRead":
                let url = try brandURL(args["ref"] as? String ?? "")
                guard let offset = args["offset"] as? Int, offset >= 0 else { throw CocoaError(.fileReadUnknown) }
                let handle = try FileHandle(forReadingFrom: url)
                defer { try? handle.close() }
                try handle.seek(toOffset: UInt64(offset))
                let chunk = try handle.read(upToCount: 196608) ?? Data()
                replyHandler(chunk.base64EncodedString(),nil)
            case "brandForget":
                if let key = args["ref"] as? String, UUID(uuidString: key) != nil {
                    UserDefaults.standard.removeObject(forKey: "brand." + key)
                }
                replyHandler(true,nil)
            case "windowState":
                replyHandler(window.styleMask.contains(.fullScreen), nil)
            case "fullscreen":
                replyHandler(true, nil)
                window.toggleFullScreen(nil)
            case "minimize":
                replyHandler(true, nil)
                if window.styleMask.contains(.fullScreen) {
                    minimizeAfterFullscreen = true
                    window.toggleFullScreen(nil)
                } else {
                    window.miniaturize(nil)
                }
            case "close":
                replyHandler(true, nil)
                DispatchQueue.main.async { self.window.performClose(nil) }
            case "begin":
                guard destination == nil else { throw CocoaError(.fileLocking) }
                let folder = args["folder"] as? String ?? ""
                func begin(_ parent: URL) {
                    do {
                        var dir = parent
                        if !folder.isEmpty {
                            dir = unique(parent, try cleanName(folder), isDirectory: true)
                            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
                            batchFolder = dir
                        }
                        destination = dir; replyHandler(dir.path, nil)
                    } catch { replyHandler(nil, error.localizedDescription) }
                }
                let downloads = try FileManager.default.url(for: .downloadsDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                if args["choose"] as? Bool == true {
                    let panel = NSOpenPanel()
                    panel.canChooseDirectories = true; panel.canChooseFiles = false
                    panel.canCreateDirectories = true; panel.directoryURL = downloads; panel.prompt = "Choose Folder"
                    panel.beginSheetModal(for: window) { answer in
                        if answer == .OK, let url = panel.url { begin(url) } else { replyHandler(false, nil) }
                    }
                } else { begin(downloads) }
            case "file":
                guard let dir = destination, stream == nil else { throw CocoaError(.fileWriteUnknown) }
                let name = try cleanName(args["name"])
                target = unique(dir, name, isDirectory: false)
                let tmp = dir.appendingPathComponent(".carousel-" + UUID().uuidString)
                guard FileManager.default.createFile(atPath: tmp.path, contents: nil) else { throw CocoaError(.fileWriteNoPermission) }
                partial = tmp; stream = try FileHandle(forWritingTo: tmp); replyHandler(true, nil)
            case "chunk":
                guard let handle = stream, let encoded = args["data"] as? String,
                      let bytes = Data(base64Encoded: encoded) else { throw CocoaError(.fileWriteUnknown) }
                try handle.write(contentsOf: bytes); replyHandler(true, nil)
            case "commit":
                guard let tmp = partial, let file = target else { throw CocoaError(.fileWriteUnknown) }
                try stream?.close(); stream = nil
                try FileManager.default.moveItem(at: tmp, to: file)
                partial = nil; target = nil; replyHandler(true, nil)
            case "end": finishBatch(); replyHandler(true, nil)
            default: replyHandler(nil, "Unknown editor command.")
            }
        } catch { replyHandler(nil, error.localizedDescription) }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { answer in completionHandler(answer == .OK ? panel.urls : nil) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "Continue")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { answer in completionHandler(answer == .alertFirstButtonReturn) }
    }
}
let app = NSApplication.shared
let studio = Studio()
app.delegate = studio
app.setActivationPolicy(.regular)
app.run()
