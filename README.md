# Picsakk

Make carousel posts for Instagram, LinkedIn and more in Malayalam, English and 8 other Indian languages. Paste your text, and Picsakk turns it into slides you can download as images. It's free and needs no account.

## ▶ Use it online

**https://midhunkmadhu.github.io/picsakk/**

It works on phone and computer, and it keeps working without internet after your first visit.

## What it can do

- Write in English, Malayalam, Tamil, Kannada, Hindi, Telugu, Bengali, Marathi, Gujarati and Urdu
- Choose from many built-in fonts
- Paste long text and have it split into slides automatically
- Add text, images, stickers, backgrounds and your signature or logo
- Make square, portrait, story or landscape slides
- Download the slides as high-quality PNG images
- Save your project and continue later

## ⬇ Download the app

| | Download | How to install |
| --- | --- | --- |
| 📱 **Android** | [**Download APK**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk-Android.apk) | Open the file on your phone and tap **Install**. If Android asks, allow installs from this source. |
| 🍎 **Mac** | [**Download for Mac**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk-macOS.zip) | Unzip it and drag **Picsakk** into **Applications**. The first time, right-click the app and choose **Open**. |
| 🐧 **Linux** | [**Download for Linux**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk-Linux.tar.gz) | Extract it, open a terminal in the folder, and run `sh install.sh`. |
| 💻 **Any computer** | [**Download HTML file**](https://github.com/MidhunkMadhu/picsakk/releases/latest/download/Picsakk.html) | Double-click it to open it in your browser. It works offline. |

All downloads are also on the [Releases page](https://github.com/MidhunkMadhu/picsakk/releases/latest).

## How to use

1. Open the website.
2. Pick your **language** from the top menu.
3. Click **Auto carousel maker**, paste your text, and click **Make carousel**.
   Use `---` on its own line to start a new slide.
4. Click a slide to edit it. You can add text, images, stickers, a background or your signature.
5. Click **Export PNGs** to download your slides.
   On Android, the pictures go to the usual save location. Tick **Choose another folder…** to pick a different one.
6. To keep working later, use **Project options → Save project**.

## Source code

The full source code is in this repository:

- `dist/` – the web app (this is also what runs on the website)
- `android/` – the Android app
- `desktop/` – the Mac and Linux apps
- `scripts/` – build scripts

Build the web and desktop packages with:

```sh
python3 scripts/build-web.py ../Releases
python3 scripts/build-desktop.py ../Releases
```

The website is published automatically by GitHub Pages whenever `dist/` changes on `main`.
