// Окно iOS-приложения: сайт из config.json в WKWebView. Config.swift создаёт scripts/prepare.mjs.
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = WebViewController()
        window?.makeKeyAndVisible()
        return true
    }
}

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var web: WKWebView!
    private let progress = UIProgressView(progressViewStyle: .bar)
    private let offline = UIStackView()
    private var observer: NSKeyValueObservation?

    override var preferredStatusBarStyle: UIStatusBarStyle {
        Config.theme.isLight ? .darkContent : .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Config.theme

        let conf = WKWebViewConfiguration()
        conf.allowsInlineMediaPlayback = true
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.applicationNameForUserAgent = Config.userAgentSuffix
        web = WKWebView(frame: .zero, configuration: conf)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.backgroundColor = Config.background
        web.isOpaque = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)

        if Config.pullToRefresh {
            let refresh = UIRefreshControl()
            refresh.addTarget(self, action: #selector(reload(_:)), for: .valueChanged)
            web.scrollView.refreshControl = refresh
        }

        progress.progressTintColor = Config.theme.isLight ? .darkGray : .white
        progress.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(progress)
        observer = web.observe(\.estimatedProgress) { [weak self] web, _ in
            self?.progress.progress = Float(web.estimatedProgress)
            self?.progress.isHidden = web.estimatedProgress >= 1
        }

        buildOffline()
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progress.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progress.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            offline.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            offline.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            offline.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, constant: -48),
        ])
        web.load(URLRequest(url: Config.startURL))
    }

    private func buildOffline() {
        let ru = Locale.preferredLanguages.first?.hasPrefix("ru") ?? false
        let uk = Locale.preferredLanguages.first?.hasPrefix("uk") ?? false
        let title = UILabel()
        title.text = uk ? "Немає з’єднання" : ru ? "Нет соединения" : "No connection"
        title.font = .systemFont(ofSize: 22, weight: .semibold)
        let button = UIButton(type: .system)
        button.setTitle(uk ? "Повторити" : ru ? "Повторить" : "Try again", for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        button.tintColor = Config.theme
        button.addTarget(self, action: #selector(retry), for: .touchUpInside)
        offline.axis = .vertical
        offline.alignment = .center
        offline.spacing = 16
        offline.addArrangedSubview(title)
        offline.addArrangedSubview(button)
        offline.isHidden = true
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)
    }

    @objc private func reload(_ sender: UIRefreshControl) {
        web.reload()
    }

    @objc private func retry() {
        offline.isHidden = true
        web.isHidden = false
        web.load(URLRequest(url: web.url ?? Config.startURL))
    }

    private func isOwn(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        return Config.hosts.contains { h in
            var h = h.lowercased()
            if h.hasPrefix("www.") { h.removeFirst(4) }
            return !h.isEmpty && (host == h || host.hasSuffix("." + h))
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme == "about" || scheme == "blob" || scheme == "data" { return decisionHandler(.allow) }
        if scheme == "http" || scheme == "https" {
            if isOwn(url) || !Config.externalInBrowser || action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    // Ссылки target=_blank открываем в том же окне.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if isOwn(url) || !Config.externalInBrowser { webView.load(action.request) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        web.scrollView.refreshControl?.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        web.scrollView.refreshControl?.endRefreshing()
        if (error as NSError).code == NSURLErrorCancelled { return }
        web.isHidden = true
        offline.isHidden = false
    }
}

extension UIColor {
    convenience init(hex: String) {
        var v: UInt64 = 0
        Scanner(string: hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))).scanHexInt64(&v)
        self.init(red: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1)
    }

    var isLight: Bool {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0
        getRed(&r, green: &g, blue: &b, alpha: nil)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.63
    }
}
