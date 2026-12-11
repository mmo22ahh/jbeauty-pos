#!/bin/bash
set -e
export TMPDIR=/tmp
DIR="/Users/momen/.gemini/antigravity/scratch/lumina-clinic-pos/desktop"
APP="$DIR/jBeauty.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# 1. Generate Peony #F4C9D6 + Deep Plum #4A182B macOS .icns icon directly in Swift (zero temp dir dependency!)
cat << 'EOF' > "$DIR/gen_icon.swift"
import Cocoa

func renderIcon(px: Int) -> Data {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: px,
        pixelsHigh: px,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(px)
    let rect = NSRect(x: 0, y: 0, width: s, height: s)
    let path = NSBezierPath(roundedRect: rect.insetBy(dx: s * 0.055, dy: s * 0.055), xRadius: s * 0.21, yRadius: s * 0.21)
    NSColor(deviceRed: 244/255, green: 201/255, blue: 214/255, alpha: 1.0).setFill()
    path.fill()
    let font = NSFont(name: "Georgia-BoldItalic", size: s * 0.45) ?? NSFont.boldSystemFont(ofSize: s * 0.43)
    let attrs: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: NSColor(deviceRed: 74/255, green: 24/255, blue: 43/255, alpha: 1.0)
    ]
    let str = NSAttributedString(string: "jB", attributes: attrs)
    let textSize = str.size()
    str.draw(at: NSPoint(x: (s - textSize.width) / 2, y: (s - textSize.height) / 2 + s * 0.01))
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

func appendUInt32BE(_ data: inout Data, _ value: UInt32) {
    var be = value.bigEndian
    data.append(Data(bytes: &be, count: 4))
}

let chunks: [(String, Data)] = [
    ("ic07", renderIcon(px: 128)),
    ("ic08", renderIcon(px: 256)),
    ("ic09", renderIcon(px: 512)),
    ("ic10", renderIcon(px: 1024)),
]

var body = Data()
for (tag, png) in chunks {
    body.append(tag.data(using: .ascii)!)
    appendUInt32BE(&body, UInt32(8 + png.count))
    body.append(png)
}

var icns = Data()
icns.append("icns".data(using: .ascii)!)
appendUInt32BE(&icns, UInt32(8 + body.count))
icns.append(body)
try! icns.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
EOF

swiftc "$DIR/gen_icon.swift" -o "$DIR/gen_icon" -framework Cocoa
"$DIR/gen_icon" "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$DIR/gen_icon" "$DIR/gen_icon.swift"

# 2. Write Info.plist
cat << 'EOF' > "$APP/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>jBeauty</string>
  <key>CFBundleDisplayName</key>
  <string>jBeauty</string>
  <key>CFBundleIdentifier</key>
  <string>clinic.jbeauty.pos</string>
  <key>CFBundleVersion</key>
  <string>1.0.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleExecutable</key>
  <string>jBeauty</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
</dict>
</plist>
EOF

# 3. Compile native macOS executable
swiftc "$DIR/main.swift" -o "$APP/Contents/MacOS/jBeauty" -framework Cocoa -framework WebKit

echo "Built $APP successfully!"
