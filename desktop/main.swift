import Cocoa
import WebKit

class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var serverProcess: Process?
    let projectDir = "/Users/momen/.gemini/antigravity/scratch/lumina-clinic-pos"
    let serverUrlKey = "jBeautyServerURL"

    let defaultCloudUrl = "https://jbeauty-pos.vercel.app"

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenus()
        setupWindow()
        loadTarget()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        stopLocalServer()
    }

    func setupMenus() {
        let mainMenu = NSMenu()

        // App Menu
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu(title: "jBeauty")
        appMenu.addItem(withTitle: "تشغيل أونلاين (سيرفر العيادة)", action: #selector(useCloudServer), keyEquivalent: "1")
        appMenu.addItem(withTitle: "تشغيل محلي (بدون إنترنت)", action: #selector(useLocalServer), keyEquivalent: "2")
        appMenu.addItem(withTitle: "تغيير رابط السيرفر...", action: #selector(promptServerURL), keyEquivalent: ",")
        appMenu.addItem(withTitle: "إعادة تحميل / Reload", action: #selector(reloadPage), keyEquivalent: "r")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "إغلاق jBeauty", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        // Edit Menu (enables Cmd+C, Cmd+V, Cmd+X, Cmd+A inside WKWebView!)
        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        // Window Menu
        let winMenuItem = NSMenuItem()
        mainMenu.addItem(winMenuItem)
        let winMenu = NSMenu(title: "Window")
        winMenu.addItem(withTitle: "Print", action: #selector(printPage), keyEquivalent: "p")
        winMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenuItem.submenu = winMenu

        NSApp.mainMenu = mainMenu
    }

    func setupWindow() {
        let screenFrame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1320, height: 840)
        let w = min(1380, screenFrame.width * 0.92)
        let h = min(880, screenFrame.height * 0.92)
        let rect = NSRect(
            x: screenFrame.midX - w / 2,
            y: screenFrame.midY - h / 2,
            width: w,
            height: h
        )

        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "jBeauty — نظام كاشير العيادة"
        window.minSize = NSSize(width: 960, height: 640)

        let config = WKWebViewConfiguration()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        webView = WKWebView(frame: window.contentView!.bounds, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self

        window.contentView?.addSubview(webView)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func savedServerURL() -> String {
        guard let raw = UserDefaults.standard.string(forKey: serverUrlKey) else {
            return defaultCloudUrl
        }
        return raw.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func loadTarget() {
        let remote = savedServerURL()
        if remote != "local" && !remote.isEmpty, let url = URL(string: remote) {
            stopLocalServer()
            window.title = "jBeauty — متصل بالسيرفر (\(url.host ?? remote))"
            webView.load(URLRequest(url: url))
            return
        }

        // Local persistent mode: ensure local Node server is running on 3456
        window.title = "jBeauty — التشغيل المحلي (Local)"
        checkLocalServerAndLoad()
    }

    func checkLocalServerAndLoad() {
        guard let checkUrl = URL(string: "http://127.0.0.1:3456/api/settings") else { return }
        var req = URLRequest(url: checkUrl)
        req.timeoutInterval = 1.2
        URLSession.shared.dataTask(with: req) { [weak self] _, response, _ in
            DispatchQueue.main.async {
                if let http = response as? HTTPURLResponse, http.statusCode == 200 {
                    self?.webView.load(URLRequest(url: URL(string: "http://127.0.0.1:3456/")!))
                } else {
                    self?.startLocalServer()
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) {
                        self?.webView.load(URLRequest(url: URL(string: "http://127.0.0.1:3456/")!))
                    }
                }
            }
        }.resume()
    }

    func startLocalServer() {
        if serverProcess != nil { return }
        let nodePaths = ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"]
        let nodeBin = nodePaths.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) ?? "/usr/bin/env"

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: nodeBin)
        if nodeBin == "/usr/bin/env" {
            proc.arguments = ["node", "\(projectDir)/server/index.mjs"]
        } else {
            proc.arguments = ["\(projectDir)/server/index.mjs"]
        }
        proc.currentDirectoryURL = URL(fileURLWithPath: projectDir)
        var env = ProcessInfo.processInfo.environment
        env["NODE_ENV"] = "production"
        proc.environment = env
        try? proc.run()
        serverProcess = proc
    }

    func stopLocalServer() {
        serverProcess?.terminate()
        serverProcess = nil
    }

    @objc func reloadPage() {
        webView.reload()
    }

    @objc func printPage() {
        let info = NSPrintInfo.shared
        let op = webView.printOperation(with: info)
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    @objc func useCloudServer() {
        UserDefaults.standard.set(defaultCloudUrl, forKey: serverUrlKey)
        loadTarget()
    }

    @objc func useLocalServer() {
        UserDefaults.standard.set("local", forKey: serverUrlKey)
        loadTarget()
    }

    @objc func promptServerURL() {
        let alert = NSAlert()
        alert.messageText = "رابط السيرفر / Server URL"
        alert.informativeText = "أدخل رابط السيرفر الأونلاين (مثل https://jbeauty-pos.vercel.app) لربط كل الأجهزة معاً، أو اضغط «تشغيل محلي» للعمل بدون إنترنت."
        alert.addButton(withTitle: "حفظ واتصال")
        alert.addButton(withTitle: "تشغيل محلي")
        alert.addButton(withTitle: "إلغاء")

        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 340, height: 24))
        input.placeholderString = defaultCloudUrl
        let cur = savedServerURL()
        input.stringValue = cur == "local" ? defaultCloudUrl : cur
        alert.accessoryView = input

        let resp = alert.runModal()
        if resp == .alertFirstButtonReturn {
            let val = input.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            UserDefaults.standard.set(val.isEmpty ? defaultCloudUrl : val, forKey: serverUrlKey)
            loadTarget()
        } else if resp == .alertSecondButtonReturn {
            UserDefaults.standard.set("local", forKey: serverUrlKey)
            loadTarget()
        }
    }

    // Handle external links (WhatsApp, etc.) and PDF popups
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if url.scheme == "http" || url.scheme == "https" {
                NSWorkspace.shared.open(url)
                return nil
            }
        }
        // Popup for PDF print preview
        let popup = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 860, height: 740),
            styleMask: [.titled, .closable, .resizable],
            backing: .buffered,
            defer: false
        )
        popup.title = "jBeauty — معاينة الطباعة / PDF"
        let childWeb = WKWebView(frame: popup.contentView!.bounds, configuration: configuration)
        childWeb.autoresizingMask = [.width, .height]
        childWeb.uiDelegate = self
        popup.contentView?.addSubview(childWeb)
        popup.center()
        popup.makeKeyAndOrderFront(nil)
        return childWeb
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        if let url = navigationAction.request.url, let host = url.host, host.contains("wa.me") || host.contains("whatsapp.com") {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
        var dest = downloads.appendingPathComponent(suggestedFilename)
        if FileManager.default.fileExists(atPath: dest.path) {
            let stamp = Int(Date().timeIntervalSince1970)
            dest = downloads.appendingPathComponent("\(stamp)-\(suggestedFilename)")
        }
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
        NSWorkspace.shared.open(downloads)
    }

    // Native JS confirm/alert/prompt
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert()
        a.messageText = "jBeauty"
        a.informativeText = message
        a.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = "تأكيد"
        a.informativeText = message
        a.addButton(withTitle: "نعم")
        a.addButton(withTitle: "إلغاء")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert()
        a.messageText = prompt
        let tf = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        tf.stringValue = defaultText ?? ""
        a.accessoryView = tf
        a.addButton(withTitle: "حفظ")
        a.addButton(withTitle: "إلغاء")
        completionHandler(a.runModal() == .alertFirstButtonReturn ? tf.stringValue : nil)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
