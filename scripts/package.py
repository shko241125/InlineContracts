"""Build a deterministic VSIX from the dependency-free runtime."""
import json
from pathlib import Path
import zipfile
from xml.etree import ElementTree as ET

root = Path(__file__).resolve().parents[1]
pkg = json.loads((root / "package.json").read_text())
manifest = ET.Element("PackageManifest", Version="2.0.0", xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011")
meta = ET.SubElement(manifest, "Metadata")
ET.SubElement(meta, "Identity", Language="en-US", Id=pkg["name"], Version=pkg["version"], Publisher=pkg["publisher"])
ET.SubElement(meta, "DisplayName").text = pkg["displayName"]
ET.SubElement(meta, "Description").text = pkg["description"]
ET.SubElement(meta, "Categories").text = "Testing"
props = ET.SubElement(meta, "Properties")
for key, value in {"Engine":pkg["engines"]["vscode"], "ExtensionDependencies":"", "ExtensionPack":"", "ExtensionKind":"workspace"}.items():
    ET.SubElement(props, "Property", Id="Microsoft.VisualStudio.Code."+key, Value=value)
install = ET.SubElement(manifest, "Installation")
ET.SubElement(install, "InstallationTarget", Id="Microsoft.VisualStudio.Code")
ET.SubElement(manifest, "Dependencies")
assets = ET.SubElement(manifest, "Assets")
ET.SubElement(assets, "Asset", Type="Microsoft.VisualStudio.Code.Manifest", Path="extension/package.json", Addressable="true")
ET.SubElement(assets, "Asset", Type="Microsoft.VisualStudio.Services.Content.Details", Path="extension/README.md", Addressable="true")
content = ET.Element("Types", xmlns="http://schemas.openxmlformats.org/package/2006/content-types")
for ext, mime in {"json":"application/json","js":"application/javascript","md":"text/markdown",**{k:"text/plain" for k in ("awk","c","cpp","java","py","rs","ts")},"vsixmanifest":"text/xml"}.items():
    ET.SubElement(content,"Default",Extension=ext,ContentType=mime)
files = {"extension.vsixmanifest":ET.tostring(manifest,encoding="utf-8"),"[Content_Types].xml":ET.tostring(content,encoding="utf-8")}
for item in ["package.json","README.md","out/*.js","examples/*","docs/PLAN.md","docs/TERMINAL_IDE_PLAN_KO.md","docs/DESIGN.md","docs/VALIDATION.md","docs/comparison.json"]:
    for p in sorted(root.glob(item)):
        files["extension/" + p.relative_to(root).as_posix()] = p.read_bytes()
assert "extension/"+pkg["main"].removeprefix("./") in files
out = root / "dist" / (pkg["name"]+"-"+pkg["version"]+".vsix")
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out,"w") as z:
    for name,data in sorted(files.items()):
        z.writestr(zipfile.ZipInfo(name),data,compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None
print(out.name)
