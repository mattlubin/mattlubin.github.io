"""
Extract highlighted text from a PDF using OCR.
Renders highlighted regions as images and OCRs them - useful when the PDF's
text layer is corrupted or has encoding issues.

Requirements:
    pip install pymupdf pytesseract pillow

    Also install Tesseract OCR:
    - Windows: https://github.com/UB-Mannheim/tesseract/wiki
      (Select additional languages during installation)
    - macOS: brew install tesseract tesseract-lang
    - Linux: sudo apt install tesseract-ocr tesseract-ocr-[lang]

    Common language codes:
      eng (English), heb (Hebrew), ara (Arabic), chi_sim (Chinese Simplified),
      chi_tra (Chinese Traditional), jpn (Japanese), kor (Korean), rus (Russian),
      deu (German), fra (French), spa (Spanish), por (Portuguese), hin (Hindi)

    Full list: https://tesseract-ocr.github.io/tessdoc/Data-Files-in-different-versions.html
"""

import sys
import json
from pathlib import Path

# Check for PyMuPDF
try:
    import fitz
except ImportError:
    print("=" * 60)
    print("ERROR: PyMuPDF (fitz) is not installed.")
    print("=" * 60)
    print()
    print("Install it with:")
    print("    pip install pymupdf")
    print()
    sys.exit(1)

# Check for OCR support
HAS_OCR = False
OCR_IMPORT_ERROR = None
try:
    import pytesseract
    from PIL import Image
    import io
    HAS_OCR = True

    # On Windows, check common install locations for Tesseract
    if sys.platform == "win32":
        import shutil
        if not shutil.which("tesseract"):
            # Try common Windows install paths
            common_paths = [
                r"C:\Program Files\Tesseract-OCR\tesseract.exe",
                r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
                Path.home() / "AppData" / "Local" / "Tesseract-OCR" / "tesseract.exe",
            ]
            for path in common_paths:
                if Path(path).exists():
                    pytesseract.pytesseract.tesseract_cmd = str(path)
                    break
except ImportError as e:
    OCR_IMPORT_ERROR = str(e)


def check_tesseract_installed() -> tuple[bool, str]:
    """Check if Tesseract is installed and accessible."""
    if not HAS_OCR:
        return False, "pytesseract or pillow not installed"

    try:
        version = pytesseract.get_tesseract_version()
        return True, f"Tesseract version {version}"
    except pytesseract.TesseractNotFoundError:
        return False, "Tesseract executable not found"


def check_language_support(lang: str) -> tuple[bool, str]:
    """Check if a language pack is installed for Tesseract."""
    if not HAS_OCR:
        return False, "OCR not available"

    try:
        langs = pytesseract.get_languages()
        if lang in langs:
            return True, f"Language '{lang}' is available"
        else:
            return False, f"Language '{lang}' not found. Available: {', '.join(sorted(langs))}"
    except Exception as e:
        return False, f"Could not check languages: {e}"


def print_installation_help(lang: str = None):
    """Print detailed installation instructions."""
    print()
    print("=" * 60)
    print("INSTALLATION INSTRUCTIONS")
    print("=" * 60)
    print()
    print("1. Install Python packages:")
    print("   pip install pymupdf pytesseract pillow")
    print()
    print("2. Install Tesseract OCR:")
    print()
    print("   WINDOWS:")
    print("   - Download from: https://github.com/UB-Mannheim/tesseract/wiki")
    print("   - Run the installer")
    print("   - Select your language(s) during installation")
    print("   - Add to PATH or set in your script:")
    print("     pytesseract.pytesseract.tesseract_cmd = r'C:\\Program Files\\Tesseract-OCR\\tesseract.exe'")
    print()
    print("   MACOS:")
    print("   - brew install tesseract tesseract-lang")
    print()
    print("   LINUX (Debian/Ubuntu):")
    if lang and lang != "eng":
        print(f"   - sudo apt install tesseract-ocr tesseract-ocr-{lang}")
    else:
        print("   - sudo apt install tesseract-ocr tesseract-ocr-[lang]")
    print()
    print("3. Common language codes for --lang option:")
    print("   eng  - English (default)")
    print("   heb  - Hebrew          ara  - Arabic")
    print("   chi_sim - Chinese (Simplified)")
    print("   chi_tra - Chinese (Traditional)")
    print("   jpn  - Japanese        kor  - Korean")
    print("   rus  - Russian         deu  - German")
    print("   fra  - French          spa  - Spanish")
    print("   por  - Portuguese      hin  - Hindi")
    print()
    print("   Full list: https://tesseract-ocr.github.io/tessdoc/Data-Files")
    print()
    print("=" * 60)


def get_highlight_regions(pdf_path: str) -> list[dict]:
    """
    Extract all highlight annotation regions from a PDF.

    Returns:
        List of dictionaries with 'page', 'rects' (list of rectangles), and 'color'
    """
    highlights = []
    doc = fitz.open(pdf_path)

    for page_num in range(len(doc)):
        page = doc[page_num]
        annots = page.annots()

        if annots is None:
            continue

        for annot in annots:
            # Check if it's a highlight annotation (type 8)
            if annot.type[0] == 8:  # Highlight
                rects = []
                quads = annot.vertices

                if quads:
                    # Convert quads to rectangles
                    for i in range(0, len(quads), 4):
                        if i + 3 < len(quads):
                            quad_points = quads[i:i+4]
                            x_coords = [p[0] for p in quad_points]
                            y_coords = [p[1] for p in quad_points]
                            rect = fitz.Rect(
                                min(x_coords), min(y_coords),
                                max(x_coords), max(y_coords)
                            )
                            rects.append(rect)
                else:
                    rects.append(annot.rect)

                if rects:
                    highlights.append({
                        "page": page_num,  # 0-indexed for internal use
                        "page_display": page_num + 1,  # 1-indexed for display
                        "rects": rects,
                        "color": annot.colors.get("stroke", None) if annot.colors else None
                    })

    doc.close()
    return highlights


def extract_highlight_images(pdf_path: str, highlights: list[dict], dpi: int = 300) -> list[dict]:
    """
    Render highlighted regions as images.
    """
    doc = fitz.open(pdf_path)
    results = []

    for h in highlights:
        page = doc[h["page"]]

        # Combine all rects for this highlight into one bounding box
        # with some padding
        if not h["rects"]:
            continue

        combined = h["rects"][0]
        for r in h["rects"][1:]:
            combined = combined | r  # Union of rectangles

        # Add padding
        padding = 5
        combined.x0 -= padding
        combined.y0 -= padding
        combined.x1 += padding
        combined.y1 += padding

        # Clip to page bounds
        combined = combined & page.rect

        # Render at high DPI for better OCR
        mat = fitz.Matrix(dpi / 72, dpi / 72)
        pix = page.get_pixmap(matrix=mat, clip=combined)

        results.append({
            "page": h["page_display"],
            "image_data": pix.tobytes("png"),
            "width": pix.width,
            "height": pix.height
        })

    doc.close()
    return results


def preprocess_image(img: "Image.Image") -> "Image.Image":
    """
    Preprocess image for better OCR results.
    Converts to grayscale and increases contrast.
    """
    # Convert to grayscale
    img = img.convert('L')

    # Increase contrast / binarize for cleaner OCR
    # Threshold to make text sharper
    threshold = 180
    img = img.point(lambda x: 255 if x > threshold else 0, '1')

    return img


def ocr_images(image_results: list[dict], lang: str = "eng", preprocess: bool = True) -> list[dict]:
    """
    OCR the extracted images using Tesseract.

    Args:
        image_results: List of dicts with 'image_data' (PNG bytes) and 'page' number
        lang: Tesseract language code (e.g., 'eng', 'heb', 'chi_sim')
        preprocess: Whether to preprocess images for better OCR
    """
    if not HAS_OCR:
        raise RuntimeError("OCR not available. Install: pip install pytesseract pillow")

    ocr_results = []

    # Configure Tesseract based on language
    # --oem 1: Use LSTM neural net only (better for complex scripts)
    # --psm 6: Assume uniform block of text
    # --psm 4: Assume single column of variable-size text (sometimes better for RTL)
    if lang in ('heb', 'ara', 'fas', 'urd'):  # RTL languages
        # For RTL languages with diacritics, try different settings
        config = '--oem 1 --psm 4'
    else:
        config = '--oem 1 --psm 6'

    for item in image_results:
        img = Image.open(io.BytesIO(item["image_data"]))

        if preprocess:
            img = preprocess_image(img)

        text = pytesseract.image_to_string(img, lang=lang, config=config)

        ocr_results.append({
            "page": item["page"],
            "text": text.strip()
        })

    return ocr_results


def save_highlight_images(image_results: list[dict], output_dir: Path):
    """Save highlight images to files for inspection."""
    output_dir.mkdir(exist_ok=True)

    for i, item in enumerate(image_results):
        img_path = output_dir / f"highlight_{i+1}_page_{item['page']}.png"
        with open(img_path, "wb") as f:
            f.write(item["image_data"])
        print(f"  Saved: {img_path}", file=sys.stderr)


def main():
    if len(sys.argv) < 2 or "--help" in sys.argv or "-h" in sys.argv:
        print("Extract highlighted text from a PDF using OCR.")
        print()
        print("Usage: python extract_highlights.py <pdf_path> [options]")
        print()
        print("Options:")
        print("  --lang LANG    Tesseract language code (default: eng)")
        print("                 Examples: eng, heb, ara, chi_sim, jpn, kor, deu, fra")
        print("  --json         Output as JSON instead of plain text")
        print("  --save-images  Save highlight images to a folder")
        print("  --no-ocr       Skip OCR, just save images")
        print("  --dpi DPI      Render DPI for OCR (default: 300, try 400+ for small text)")
        print("  --no-preprocess  Skip image preprocessing (try if results are poor)")
        print("  --check        Check if all dependencies are installed")
        print("  --help, -h     Show this help message")
        print()
        if len(sys.argv) < 2:
            print_installation_help()
        sys.exit(0 if "--help" in sys.argv or "-h" in sys.argv else 1)

    # Check dependencies
    if "--check" in sys.argv:
        print("Checking dependencies...")
        print()

        print(f"[OK] PyMuPDF (fitz) is installed")

        if HAS_OCR:
            print(f"[OK] pytesseract is installed")
            print(f"[OK] Pillow (PIL) is installed")
        else:
            print(f"[MISSING] OCR libraries: {OCR_IMPORT_ERROR}")

        tesseract_ok, tesseract_msg = check_tesseract_installed()
        if tesseract_ok:
            print(f"[OK] {tesseract_msg}")
        else:
            print(f"[MISSING] Tesseract: {tesseract_msg}")

        # Check for English (default) and list available languages
        if tesseract_ok:
            eng_ok, eng_msg = check_language_support("eng")
            if eng_ok:
                print(f"[OK] {eng_msg}")
            else:
                print(f"[INFO] {eng_msg}")

        print()
        if HAS_OCR and tesseract_ok:
            print("All dependencies are installed! Ready to extract highlights.")
            print()
            print("Use --lang to specify OCR language (e.g., --lang heb for Hebrew)")
        else:
            print("Some dependencies are missing.")
            print_installation_help()
        sys.exit(0)

    pdf_path = sys.argv[1]
    output_json = "--json" in sys.argv
    save_images = "--save-images" in sys.argv
    no_ocr = "--no-ocr" in sys.argv
    preprocess = "--no-preprocess" not in sys.argv

    # Parse language
    lang = "eng"
    if "--lang" in sys.argv:
        idx = sys.argv.index("--lang")
        if idx + 1 < len(sys.argv):
            lang = sys.argv[idx + 1]

    # Parse DPI
    dpi = 300
    if "--dpi" in sys.argv:
        idx = sys.argv.index("--dpi")
        if idx + 1 < len(sys.argv):
            dpi = int(sys.argv[idx + 1])

    if not Path(pdf_path).exists():
        print(f"Error: File not found: {pdf_path}")
        sys.exit(1)

    print(f"Extracting highlights from: {pdf_path}", file=sys.stderr)

    # Step 1: Find highlight regions
    highlights = get_highlight_regions(pdf_path)

    if not highlights:
        print("No highlights found in the PDF.", file=sys.stderr)
        sys.exit(0)

    print(f"Found {len(highlights)} highlight(s)", file=sys.stderr)

    # Step 2: Render highlighted regions as images
    print("Rendering highlight regions...", file=sys.stderr)
    image_results = extract_highlight_images(pdf_path, highlights, dpi=dpi)

    # Save images if requested
    if save_images or no_ocr:
        output_dir = Path(pdf_path).stem + "_highlight_images"
        print(f"Saving images to: {output_dir}/", file=sys.stderr)
        save_highlight_images(image_results, Path(output_dir))

    if no_ocr:
        print("Skipping OCR (--no-ocr flag set)", file=sys.stderr)
        sys.exit(0)

    # Step 3: OCR the images - check dependencies first
    if not HAS_OCR:
        print()
        print("=" * 60)
        print("ERROR: OCR libraries not installed")
        print("=" * 60)
        print(f"Import error: {OCR_IMPORT_ERROR}")
        print()
        print("Install with:")
        print("    pip install pytesseract pillow")
        print()
        print("Images have been saved to the _highlight_images folder.")
        print("Install the dependencies and run again, or use --no-ocr to skip OCR.")
        print_installation_help()
        sys.exit(1)

    # Check Tesseract is installed
    tesseract_ok, tesseract_msg = check_tesseract_installed()
    if not tesseract_ok:
        print()
        print("=" * 60)
        print("ERROR: Tesseract OCR not found")
        print("=" * 60)
        print(f"Details: {tesseract_msg}")
        print_installation_help()
        sys.exit(1)

    # Check if the specified language is available
    lang_ok, lang_msg = check_language_support(lang)
    if not lang_ok:
        print()
        print("=" * 60)
        print(f"WARNING: Language '{lang}' not found in Tesseract")
        print("=" * 60)
        print(f"Details: {lang_msg}")
        print()
        print("OCR will proceed but may fail or produce poor results.")
        print("Install the language pack for better results.")
        print_installation_help(lang)
        print()

    print(f"Running OCR with language: {lang}", file=sys.stderr)
    if not preprocess:
        print("Image preprocessing disabled (--no-preprocess)", file=sys.stderr)
    ocr_results = ocr_images(image_results, lang=lang, preprocess=preprocess)

    # Output results
    if output_json:
        print(json.dumps(ocr_results, ensure_ascii=False, indent=2))
    else:
        for h in ocr_results:
            print(f"\n{'='*50}")
            print(f"Page {h['page']}:")
            print(f"{h['text']}")

    # Save to file
    output_path = Path(pdf_path).stem + "_highlights"
    if output_json:
        output_file = output_path + ".json"
        with open(output_file, "w", encoding="utf-8") as f:
            json.dump(ocr_results, f, ensure_ascii=False, indent=2)
    else:
        output_file = output_path + ".txt"
        with open(output_file, "w", encoding="utf-8") as f:
            for h in ocr_results:
                f.write(f"\n{'='*50}\n")
                f.write(f"Page {h['page']}:\n")
                f.write(f"{h['text']}\n")

    print(f"\nResults saved to: {output_file}", file=sys.stderr)


if __name__ == "__main__":
    main()
