import subprocess
import shutil
import sys
from pathlib import Path

# Paths
repo_root = Path(__file__).parent.resolve()
webui_dir = repo_root / "webui"
dist_dir = repo_root / "dist"
build_dir = repo_root / "build"

print("Step 1: Building React Web UI...")
# Run npm run build in webui folder
npm_cmd = shutil.which("npm")
if not npm_cmd:
    print("Error: npm not found on PATH. Please ensure Node.js is installed.")
    sys.exit(1)

try:
    subprocess.run([npm_cmd, "run", "build"], cwd=str(webui_dir), check=True)
    print("React Web UI built successfully.")
except subprocess.CalledProcessError as e:
    print(f"Error building React Web UI: {e}")
    sys.exit(1)

print("\nStep 2: Cleaning up previous builds...")
for folder in [dist_dir, build_dir]:
    if folder.exists():
        try:
            shutil.rmtree(folder)
        except Exception as err:
            print(f"Warning: Could not clean {folder}: {err}")

# Step 2.5: Generate .ico from png using PIL
print("\nStep 2.5: Generating nanobot.ico from nanobot_logo.png...")
try:
    from PIL import Image
    logo_path = repo_root / "nanobot_logo.png"
    ico_path = repo_root / "nanobot.ico"
    if logo_path.exists():
        img = Image.open(logo_path)
        img.save(ico_path, format="ICO", sizes=[(16,16), (32,32), (48,48), (64,64), (128,128), (256,256)])
        print("[OK] Created nanobot.ico successfully.")
    else:
        print("Warning: nanobot_logo.png not found, skipping ICO generation.")
except Exception as e:
    print(f"Warning: Failed to generate ICO file: {e}")

print("\nStep 3: Running PyInstaller...")
# PyInstaller command
pyinstaller_cmd = [
    sys.executable, "-m", "PyInstaller",
    "--name=nanobot",
    "--onefile",
    "--noconsole",
    # Add compiled React frontend dist folder
    f"--add-data={webui_dir / 'dist'};webui/dist",
    # Add agent skills folder
    f"--add-data={repo_root / 'nanobot' / 'skills'};nanobot/skills",
    # Add bridge directory files (ignoring large node_modules if present, as it sets it up dynamically)
    f"--add-data={repo_root / 'bridge'};bridge",
]

# Add icon if generated
ico_path = repo_root / "nanobot.ico"
if ico_path.exists():
    pyinstaller_cmd.extend(["--icon", str(ico_path)])

# Entry point
pyinstaller_cmd.append(str(repo_root / "nanobot" / "__main__.py"))

print("Executing command:", " ".join(pyinstaller_cmd))
try:
    subprocess.run(pyinstaller_cmd, check=True)
    print("\n[OK] Standalone nanobot.exe built successfully at dist/nanobot.exe!")
except subprocess.CalledProcessError as e:
    print(f"Error packaging with PyInstaller: {e}")
    sys.exit(1)

