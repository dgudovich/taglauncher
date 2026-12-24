import Darwin
import Foundation

struct ApplicationRecord: Codable {
    let path: String
    let name: String
    let bundleId: String?
    let finderTags: [String]
}

struct CatalogIssue: Codable {
    let path: String
    let operation: String
    let message: String
}

struct Catalog: Codable {
    let version: Int
    let applications: [ApplicationRecord]
    let issues: [CatalogIssue]
}

enum CatalogError: Error, CustomStringConvertible {
    case invalidArguments(String)
    case metadata(String)

    var description: String {
        switch self {
        case .invalidArguments(let message), .metadata(let message): return message
        }
    }
}

// Read the actual filesystem attribute, not a potentially stale Spotlight result.
func readFinderTags(at path: String) throws -> [String] {
    let key = "com.apple.metadata:_kMDItemUserTags"
    for _ in 0..<3 {
        let size = getxattr(path, key, nil, 0, 0, 0)
        if size < 0 {
            if errno == ENOATTR { return [] }
            throw CatalogError.metadata(String(cString: strerror(errno)))
        }
        if size == 0 { return [] }
        guard size <= 1024 * 1024 else { throw CatalogError.metadata("Tag attribute is unexpectedly large") }
        var bytes = [UInt8](repeating: 0, count: size)
        let readSize = getxattr(path, key, &bytes, bytes.count, 0, 0)
        if readSize < 0 {
            if errno == ERANGE { continue } // A Finder edit raced with the size read.
            if errno == ENOATTR { return [] }
            throw CatalogError.metadata(String(cString: strerror(errno)))
        }
        let value = try PropertyListSerialization.propertyList(from: Data(bytes.prefix(readSize)), format: nil)
        guard let values = value as? [String] else { throw CatalogError.metadata("Finder tags are not a string array") }
        let tags = values.map { value -> String in
            if let newline = value.lastIndex(of: "\n"),
               let color = Int(value[value.index(after: newline)...]), (0...7).contains(color) {
                return String(value[..<newline])
            }
            return value
        }.filter { !$0.isEmpty }
        return Array(Set(tags)).sorted()
    }
    throw CatalogError.metadata("Finder tags changed repeatedly during the read; retry")
}

func scan(roots: [String]) -> Catalog {
    let fm = FileManager.default
    var applications: [ApplicationRecord] = []
    var issues: [CatalogIssue] = []
    var seen = Set<String>()

    func inspect(_ candidate: URL) {
        let url = candidate.resolvingSymlinksInPath().standardizedFileURL
        guard seen.insert(url.path).inserted else { return }
        // iPhone/iPad apps installed on Apple silicon use a WrappedBundle.
        let infoCandidates = ["Contents/Info.plist", "Info.plist", "WrappedBundle/Info.plist"]
            .map { url.appendingPathComponent($0) }
        guard let infoURL = infoCandidates.first(where: { fm.fileExists(atPath: $0.path) }) else {
            issues.append(CatalogIssue(path: url.path, operation: "read application metadata", message: "No application Info.plist found"))
            return
        }
        do {
            let data = try Data(contentsOf: infoURL)
            guard let info = try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] else {
                throw CatalogError.metadata("Application Info.plist is not a dictionary")
            }
            let tags = try readFinderTags(at: url.path)
            let explicitlyTagged = !tags.isEmpty
            let executable = info["CFBundleExecutable"] as? String ?? ""
            let packageType = info["CFBundlePackageType"] as? String ?? "APPL"
            // Keep explicitly categorized tools even if their bundle is a background helper.
            // LSUIElement is deliberately allowed: many useful menu bar apps use it.
            let backgroundOnly = (info["LSBackgroundOnly"] as? Bool) == true
            let installerNames = ["osxuninst", "launchatloginhelper", "uninstaller"]
            let leafName = url.deletingPathExtension().lastPathComponent
            let installer = installerNames.contains(leafName.lowercased()) || leafName.lowercased().hasPrefix("uninstall ") || leafName.lowercased().hasSuffix(" uninstaller")
            guard explicitlyTagged || (packageType == "APPL" && !executable.isEmpty && !backgroundOnly && !installer) else { return }
            let localized = Bundle(url: url)?.localizedInfoDictionary ?? [:]
            let name = [
                localized["CFBundleDisplayName"] as? String,
                info["CFBundleDisplayName"] as? String,
                localized["CFBundleName"] as? String,
                info["CFBundleName"] as? String,
                leafName,
            ].compactMap { $0 }
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .first { !$0.isEmpty } ?? leafName
            applications.append(ApplicationRecord(path: url.path, name: name, bundleId: info["CFBundleIdentifier"] as? String, finderTags: tags))
        } catch {
            // A denied or corrupt tag read is not the same as an untagged application.
            issues.append(CatalogIssue(path: url.path, operation: "read application metadata", message: (error as NSError).localizedDescription))
        }
    }

    for path in roots {
        let root = URL(fileURLWithPath: (path as NSString).expandingTildeInPath)
        var isDirectory: ObjCBool = false
        guard fm.fileExists(atPath: root.path, isDirectory: &isDirectory) else { continue }
        if root.pathExtension.lowercased() == "app" { inspect(root); continue }
        guard isDirectory.boolValue else { continue }
        guard let enumerator = fm.enumerator(
            at: root,
            includingPropertiesForKeys: [.isDirectoryKey, .isSymbolicLinkKey],
            options: [.skipsHiddenFiles],
            errorHandler: { url, error in
                issues.append(CatalogIssue(path: url.path, operation: "enumerate applications", message: error.localizedDescription))
                return true
            }
        ) else {
            issues.append(CatalogIssue(path: root.path, operation: "enumerate applications", message: "Cannot read application directory"))
            continue
        }
        for case let url as URL in enumerator {
            if ["__MACOSX", "Contents"].contains(url.lastPathComponent), url.pathExtension.lowercased() != "app" {
                enumerator.skipDescendants()
                continue
            }
            if url.pathExtension.lowercased() == "app" {
                enumerator.skipDescendants() // Never expose helpers inside an application bundle.
                inspect(url)
            } else if (try? url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true {
                enumerator.skipDescendants()
            }
        }
    }
    applications.sort { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    return Catalog(version: 1, applications: applications, issues: issues)
}

func run() throws {
    var arguments = Array(CommandLine.arguments.dropFirst())
    if arguments == ["--help"] {
        print("Usage: app-catalog [--roots-json JSON_ARRAY]\nRead-only JSON catalog of application bundles and Finder tags.")
        return
    }
    var roots = ["/Applications", "~/Applications", "/System/Applications", "/System/Library/CoreServices/Finder.app"]
    while !arguments.isEmpty {
        let option = arguments.removeFirst()
        guard !arguments.isEmpty else { throw CatalogError.invalidArguments("Missing value for \(option)") }
        let value = arguments.removeFirst()
        switch option {
        case "--roots-json":
            guard let data = value.data(using: .utf8), let list = try JSONSerialization.jsonObject(with: data) as? [String], !list.isEmpty else {
                throw CatalogError.invalidArguments("--roots-json must be a nonempty JSON array of paths")
            }
            guard list.allSatisfy({ $0.hasPrefix("/") || $0.hasPrefix("~/") }) else {
                throw CatalogError.invalidArguments("Application roots must be absolute paths or begin with ~/")
            }
            roots = list
        default: throw CatalogError.invalidArguments("Unknown option: \(option)")
        }
    }
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    let output = try encoder.encode(scan(roots: roots))
    FileHandle.standardOutput.write(output)
    FileHandle.standardOutput.write(Data([10]))
}

do { try run() } catch {
    FileHandle.standardError.write(Data("app-catalog: \(error)\n".utf8))
    exit(1)
}
