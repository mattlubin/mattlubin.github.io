# PDF Highlight Extractor

Extract highlighted text from PDF files using OCR. This tool is especially useful when a PDF's text layer is corrupted, is from a scanned document or an image, or if the document has encoding issues (especially common in languages with different orthography than English).

## How It Works

1. Scans the PDF for highlight annotations
2. Renders each highlighted region as a high-resolution image
3. Runs OCR (Optical Character Recognition) on each image
4. Outputs the recognized text with page numbers

## Requirements

### Python Packages

```bash
pip install pymupdf pytesseract pillow
```

### Tesseract OCR

You must also install Tesseract OCR (the actual OCR engine):

**Windows:**
1. Download from: https://github.com/UB-Mannheim/tesseract/wiki
2. Run the installer
3. During installation, select any additional languages you need (e.g., Hebrew, Arabic, Chinese)
4. The script will automatically find Tesseract in `C:\Program Files\Tesseract-OCR\` but you may have to add to PATH 

**macOS:**
```bash
brew install tesseract tesseract-lang
```

**Linux (Debian/Ubuntu):**
```bash
sudo apt install tesseract-ocr tesseract-ocr-[lang]
# Example for Hebrew:
sudo apt install tesseract-ocr tesseract-ocr-heb
```

### Verify Installation

Run the check command to verify everything is installed:

```bash
python extract_highlights.py --check
```

## Usage

### Basic Usage

```bash
python extract_highlights.py document.pdf
```

### Specify Language

Use the `--lang` flag to specify the OCR language:

```bash
python extract_highlights.py document.pdf --lang heb    # Hebrew
python extract_highlights.py document.pdf --lang ara    # Arabic
python extract_highlights.py document.pdf --lang chi_sim  # Chinese (Simplified)
python extract_highlights.py document.pdf --lang jpn    # Japanese
```

### Common Language Codes

| Code | Language |
|------|----------|
| `eng` | English (default) |
| `heb` | Hebrew |
| `ara` | Arabic |
| `chi_sim` | Chinese (Simplified) |
| `chi_tra` | Chinese (Traditional) |
| `jpn` | Japanese |
| `kor` | Korean |
| `rus` | Russian |
| `deu` | German |
| `fra` | French |
| `spa` | Spanish |
| `por` | Portuguese |
| `hin` | Hindi |

Full list: https://tesseract-ocr.github.io/tessdoc/Data-Files

### All Options

```
Usage: python extract_highlights.py <pdf_path> [options]

Options:
  --lang LANG       Tesseract language code (default: eng)
  --json            Output as JSON instead of plain text
  --save-images     Save highlight images to a folder
  --no-ocr          Skip OCR, just save images
  --dpi DPI         Render DPI for OCR (default: 300, try 400+ for small text)
  --no-preprocess   Skip image preprocessing (try if results are poor)
  --check           Check if all dependencies are installed
  --help, -h        Show help message
```

## Examples

### Extract Hebrew highlights and save as JSON

```bash
python extract_highlights.py "ספר.pdf" --lang heb --json
```

### Save highlight images for inspection (without OCR)

```bash
python extract_highlights.py document.pdf --no-ocr --save-images
```

### Use higher DPI for small text

```bash
python extract_highlights.py document.pdf --lang heb --dpi 400
```

### Disable preprocessing if results look wrong

```bash
python extract_highlights.py document.pdf --lang heb --no-preprocess
```

## Output

The script outputs results to:
- **Console**: Displays each highlight with its page number
- **File**: Saves to `[filename]_highlights.txt` or `[filename]_highlights.json`


## Troubleshooting

### "Tesseract executable not found"

Make sure Tesseract OCR is installed (not just the Python package). See installation instructions above.

### "Language 'xyz' not found"

The language pack isn't installed. On Windows, re-run the Tesseract installer and select the language. On Linux: `sudo apt install tesseract-ocr-xyz`

### Poor OCR quality

Try these options:
- Increase DPI: `--dpi 400` or `--dpi 450`
- Disable preprocessing: `--no-preprocess`
- Save images to inspect: `--save-images`

### Hebrew/Arabic text looks garbled

RTL (right-to-left) languages with diacritics can be challenging. The script uses optimized settings for these languages, but results may vary. Often the difference is in the encoding; try opening the output file/text in different text editors.
