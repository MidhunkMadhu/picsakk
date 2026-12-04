"""Linux host for the offline editor (GTK 3 and WebKitGTK)."""
import base64
import json
import os
import sys
from pathlib import Path
import tempfile
import sqlite3
import mimetypes
import uuid

import gi
gi.require_version("Gtk", "3.0")
try:
    gi.require_version("WebKit2", "4.1")
except ValueError:
    gi.require_version("WebKit2", "4.0")
from gi.repository import Gdk, GLib, Gtk, WebKit2


def valid_name(value):
    if not isinstance(value, str) or not value or value in {".", ".."} or Path(value).name != value:
        raise ValueError("Invalid output name.")
    return value


def available(parent, name, directory=False):
    first = parent / valid_name(name)
    candidate = first
    suffix = "" if directory else first.suffix
    stem = name[:-len(suffix)] if suffix else name
    i = 1
    while os.path.lexists(candidate):
        candidate = parent / f"{stem} ({i}){suffix}"
        i += 1
    return candidate


class Window(Gtk.Window):
    def __init__(self):
        super().__init__(title="Picsakk")
        self.set_default_size(1200, 800)
        self.entry = Path(__file__).with_name("Studio.html").resolve().as_uri()
        self.destination = self.target = self.temp = self.stream = self.batch = None
        self.closing = False
        manager = WebKit2.UserContentManager()
        manager.register_script_message_handler("linuxStudio")
        manager.connect("script-message-received::linuxStudio", self.message)
        self.web = WebKit2.WebView.new_with_user_content_manager(manager)
        self.web.connect("decide-policy", self.navigation)
        self.add(self.web)
        self.connect("delete-event", self.before_close)
        self.connect("destroy", self.destroyed)
        self.connect("key-press-event", self.shortcuts)
        self.connect("window-state-event", self.window_state_changed)
        self.web.load_uri(self.entry)
        self.show_all()

    def navigation(self, web, decision, kind):
        if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            decision.ignore()
            return True
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and decision.get_request().get_uri() != self.entry:
            decision.ignore()
            return True
        return False

    def window_state_changed(self, _, event):
        if event.changed_mask & Gdk.WindowState.FULLSCREEN:
            expanded = bool(event.new_window_state & Gdk.WindowState.FULLSCREEN)
            self.web.run_javascript("window.carouselFullScreen?.(" + json.dumps(expanded) + ")", None, None, None)
        return False

    def before_close(self, *_):
        if self.closing:
            return False
        self.web.run_javascript("Promise.resolve(window.carouselFlush?.()).then(ok=>{if(ok!==false)window.webkit.messageHandlers.linuxStudio.postMessage(JSON.stringify({id:0,action:'close'}))})", None, None, None)
        return True

    def shortcuts(self, _, event):
        if event.state & Gdk.ModifierType.CONTROL_MASK:
            if event.keyval == Gdk.KEY_w:
                self.close()
                return True
            if event.keyval == Gdk.KEY_n:
                self.web.run_javascript("window.carouselNewProject?.()", None, None, None)
                return True
        return False

    def cleanup(self):
        if self.stream:
            self.stream.close()
        if self.temp:
            self.temp.unlink(missing_ok=True)
        if self.batch:
            try:
                self.batch.rmdir()
            except OSError:
                pass
        self.destination = self.target = self.temp = self.stream = self.batch = None

    def destroyed(self, *_):
        self.cleanup()
        Gtk.main_quit()

    def begin(self, args):
        if self.destination:
            raise ValueError("Finish the current save first.")
        folder = Path(GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) or Path.home() / "Downloads")
        if args["choose"]:
            dialog = Gtk.FileChooserDialog(title="Choose export folder", transient_for=self,
                                           action=Gtk.FileChooserAction.SELECT_FOLDER)
            dialog.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Choose Folder", Gtk.ResponseType.OK)
            dialog.set_current_folder(str(folder))
            accepted = dialog.run() == Gtk.ResponseType.OK
            selected = dialog.get_filename()
            dialog.destroy()
            if not accepted:
                return False
            folder = Path(selected)
        folder.mkdir(parents=True, exist_ok=True)
        if args["folder"]:
            folder = available(folder, args["folder"], directory=True)
            folder.mkdir()
            self.batch = folder
        self.destination = folder
        return str(folder)

    def brand(self, args):
        action = args["action"]
        root = Path(GLib.get_user_config_dir()) / "picsakk"
        root.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(root / "brand-links.sqlite") as db:
            db.execute("CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, path TEXT NOT NULL)")
            if action == "brandPick":
                dialog = Gtk.FileChooserDialog(title="Link brand image", transient_for=self, action=Gtk.FileChooserAction.OPEN)
                dialog.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Link image", Gtk.ResponseType.OK)
                supported = Gtk.FileFilter()
                supported.set_name("PNG, JPEG, GIF, WebP and SVG")
                for mime in ["image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"]:
                    supported.add_mime_type(mime)
                dialog.add_filter(supported)
                ok = dialog.run() == Gtk.ResponseType.OK
                filename = dialog.get_filename()
                dialog.destroy()
                if not ok:
                    return False
                path = Path(filename)
                mime = mimetypes.guess_type(path.name)[0]
                if mime not in {"image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml"}:
                    raise ValueError("Unsupported image format.")
                key = str(uuid.uuid4())
                db.execute("INSERT INTO links VALUES (?, ?)", (key, str(path)))
                return json.dumps(dict(ref=key, name=path.name, mime=mime))
            key = args["ref"]
            if action == "brandForget":
                db.execute("DELETE FROM links WHERE id=?", (key,))
                return True
            row = db.execute("SELECT path FROM links WHERE id=?", (key,)).fetchone()
            if action == "brandInfo":
                return bool(row and Path(row[0]).is_file() and os.access(row[0], os.R_OK))
            if action != "brandRead" or row is None:
                raise ValueError("Relink this image to use it.")
            with open(row[0], "rb") as image:
                image.seek(int(args["offset"]))
                return base64.b64encode(image.read(196608)).decode("ascii")

    def perform(self, args):
        action = args["action"]
        if action == "clipboardWrite":
            clipboard = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)
            clipboard.set_text(args["text"], -1)
            clipboard.store()
            return True
        if action == "clipboardRead":
            return Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).wait_for_text() or ""
        if action.startswith("brand"):
            return self.brand(args)
        if action == "windowState":
            return bool(self.get_window().get_state() & Gdk.WindowState.FULLSCREEN)
        if action == "minimize":
            self.iconify()
            return True
        if action == "fullscreen":
            if self.get_window().get_state() & Gdk.WindowState.FULLSCREEN:
                self.unfullscreen()
            else:
                self.fullscreen()
            return True
        if action == "begin":
            return self.begin(args)
        if action == "close":
            self.closing = True
            GLib.idle_add(self.close)
        elif action == "end":
            self.cleanup()
        elif action == "file" and self.destination and self.stream is None:
            self.target = available(self.destination, args["name"])
            self.stream = tempfile.NamedTemporaryFile(dir=self.destination, prefix=".carousel-", delete=False)
            self.temp = Path(self.stream.name)
        elif action == "chunk" and self.stream:
            self.stream.write(base64.b64decode(args["data"], validate=True))
        elif action == "commit" and self.stream:
            self.stream.close()
            # Linking fails safely if another process claimed our chosen filename.
            os.link(self.temp, self.target)
            self.temp.unlink()
            self.stream = self.temp = self.target = None
        else:
            raise ValueError("Invalid save operation.")
        return True

    def message(self, _, result):
        if self.web.get_uri() != self.entry:
            return
        args = json.loads(result.get_js_value().to_string())
        try:
            value, error = self.perform(args), None
        except (OSError, ValueError, KeyError, sqlite3.Error) as exc:
            value, error = None, str(exc)
        js = "window.carouselReply(%d,%s,%s)" % (args["id"], json.dumps(value), json.dumps(error))
        self.web.run_javascript(js, None, None, None)


if __name__ == "__main__":
    if "--probe" in sys.argv:
        raise SystemExit(0 if WebKit2.get_major_version() >= 2 and (WebKit2.get_major_version(), WebKit2.get_minor_version()) >= (2, 40) else 1)
    window = Window()
    Gtk.main()
