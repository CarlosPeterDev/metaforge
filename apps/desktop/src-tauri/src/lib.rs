// MetaForge desktop shell. All metadata logic lives in the shared web core.
// This shell registers no commands and no plugins: the webview has no
// filesystem, shell or network capability beyond what a browser tab has.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running MetaForge");
}
