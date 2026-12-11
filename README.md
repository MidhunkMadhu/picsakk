# Picsakk

Make carousel posts for Instagram, LinkedIn and more. Paste your text, and Picsakk turns it into slides you can save as images. It's free, has no ads and needs no account.

## ▶ Open Picsakk

**https://midhunkmadhu.github.io/picsakk/**

Works on phone and computer, right in the browser. After your first visit it keeps working without internet.

## ⬇ Install the app

| | Download | How to install |
| --- | --- | --- |
| 📱 **Android** | [**Download APK**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk-Android.apk) | Open the file on your phone and tap **Install**. If Android asks, allow installs from this source. |
| 🍎 **Mac** | [**Download for Mac**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk-macOS.zip) | Unzip it and drag **Picsakk** into **Applications**. The first time, right-click the app and choose **Open**. |
| 🐧 **Linux** | [**Download for Linux**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk-Linux.tar.gz) | Extract it, open a terminal in the folder, and run `sh install.sh`. |

All downloads are also on the [Releases page](https://github.com/MidhunkMadhu/picsakk/releases/latest).

## ✍ How to use

1. **Start with your text.** Tap **Auto carousel maker**, paste your text and tap **Make carousel**. Start each paragraph on a new line. The maker fills each slide to its bottom margin, carrying in text from the next paragraph when it fits. Enter an optional word target for shorter slides, or put `---` on its own line to force a new slide. To place a single text box yourself, tap **Add text**.
2. **Edit text on the slide.** Tap inside a text box to type. Tap its border to select it, or double-tap the border to type. Drag the border to move the box or a handle to resize it. An empty box keeps a dashed outline in the editor until you add text. Highlight words to give them their own font, size, color, bold, italic, underline, subscript or superscript. Cut, Copy and Paste are there too.
3. **Design the slide.** Add images, collages, stickers, a background or your signature. **Crop image** opens a frame you can drag to trim a photo. **Slide settings** sets the typeface, alignment, spacing and margins for the whole slide; **Apply style to all slides** copies them to every slide.
4. **Manage slides.** Tap **Slides** to see all of them, and use the arrows below the slide to move between them. Right-click, Control-click on Mac, or long-press a thumbnail to insert a slide after it, duplicate it, move it, or delete it. With a thumbnail focused, use Up and Down to select slides. Hold Alt (Option on Mac) while pressing an arrow key to reorder them. **Undo** and **Redo** fix any mistake.
5. **Save the pictures.** Tap **Export PNGs** to save every slide as an image. On Android the pictures go to the usual save location; tick **Choose another folder…** to pick a different place.
6. **Continue later.** Use **Project options → Save project**, then **Open project…** next time.

On Android a few buttons have shorter names: **Settings** (Slide settings), **File options** (Project options) and **Save** (Export PNGs). Use **Add photo** or **Stickers** below the slide. For editable text symbols, choose **Options → Symbols**. The trash button beside **Auto carousel maker** deletes the selected object.

## Source code

Everything is in [`src/`](src): the web app (`web/`, which is also the website), the Android app, the Mac and Linux apps, and the build scripts.

**PowerPoint and PDF.** Under **Project options** (**File options** on Android), choose **Save as PowerPoint** or **Save as PDF**. PowerPoint offers editable text or an exact slide image. PDF keeps one slide image per page. Save a JSON project to continue editing in Picsakk.
