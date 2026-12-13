# Privacy policy

*Last updated: 13 December 2026* · [Español](#política-de-privacidad)

pop_OUT is a free, open-source focus companion. **It does not collect, send, sell or share any data.** There is no account, server, analytics, advertising or tracking, and none of the apps makes network requests. Everything pop_OUT knows stays on your device, and you can delete it at any time.

This policy covers every pop_OUT app: the browser extension, the Windows and Linux apps, the Android and iOS apps, and the website with its demo. The source code is public, so you can check every statement here: [github.com/adnanbkz/pop_OUT](https://github.com/adnanbkz/pop_OUT).

## The short version

- pop_OUT reads only what it needs to tell whether you're on your task: the active tab or app, and whether you're away. It reads this on your device and never sends it anywhere.
- It doesn't keep a browsing history, window titles or your keystrokes in other apps. Where an app counts distractions, it keeps only the name of the app or site and how many times, as described below.
- Each app keeps your settings and a few focus numbers on your device. The session in progress is deleted when it ends (the browser extension keeps a finished one, without site names, until you start a new one or restart the browser).
- Uninstalling deletes everything, except on Windows and Linux, where the data folder can stay (see [Deleting your data](#deleting-your-data)).

## What each app reads, keeps and deletes

### Browser extension (Chrome, Edge, Brave, Firefox)

- **Reads, while a session runs:** the address of the active tab, to compare it with your preset; whether the browser window is in front; and whether you're idle. The popup also reads the active tab's address each time you open it, and *Test pop-up on the current tab* in Settings reads the addresses of the tabs in your window, to show the test on the last web page you used. Neither saves them. It can't see incognito or private windows unless you allow that in the browser's extension settings.
- **Keeps,** in the browser's local extension storage on this device (never synced):
  - your settings, presets and imported pets, the preset and length you used last, and whether you closed the welcome card and the incognito tip;
  - the session in progress: task name, goal and time. While it runs, it also keeps the names of the distracting sites you open and how many times, so the pet can point out a site you keep going back to; the sites you allowed for this session only; and which tab you last worked in (its number only, never what's in it), for "Take me back";
  - daily totals for the popup's 7-day chart: focus time, sessions, goals reached, nudges and comebacks. Numbers only, never site names or tasks.
- **For how long:** the site names, the sites allowed for the session and the work tab are deleted when you reach the goal or stop. Stopping deletes the session; a finished session is deleted the next time the browser starts. Daily totals are kept for 14 days, and older days are dropped automatically.
- **To delete it:** Settings → General → **Delete daily totals** deletes the totals. Removing the extension deletes everything it saved.
- **Permissions:**
  - *Tabs* and *site access*: to see the active tab's address and to draw your pet on the page.
  - *Idle*: to pause when you step away.
  - *Alarms*: to wake up only when something is due (the next minute of the timer, a nudge, the end of a break) instead of running all the time.
  - *Notifications*: a message when the pet can't be drawn on a page, or when you reach your goal or a milestone while the browser is in the background.
  - *Scripting*: to put the pet's small script into the page you're on when it pops out. That script only draws the pet and its bubble, and listens for Esc to close it; it doesn't read what's on the page.
  - *Storage*: to keep the data above on your device.

### Windows

- **Reads:**
  - the name of the app in front and its window title, kept only in memory. The title tells it which site is open in a browser tab;
  - whether you're idle; when your PC sleeps, wakes or is unlocked; and, only while a session is idle, whether the mouse has moved (yes or no: no position, no keystrokes);
  - whether the PC is locked, a presentation is on, or a full-screen app or game is in front (Windows' own "busy" signal), so good news can wait;
  - when you add apps to a preset, the apps that are open right now, to show them in the picker. That list isn't saved.
- **Keeps,** in your user folder (`%APPDATA%\io.github.adnanbkz.popout`):
  - settings, presets, pets (imported pictures included) and your last five tasks (the name you typed, the preset and the length), so the task box can suggest them and the tray can start the last three again;
  - daily focus statistics: minutes, finished sessions, nudges, and how many times something pulled you away. A detour is counted under the app's program name (for example Discord), a well-known site (for example YouTube) or an entry from your own lists. Any other web page counts as "Other websites", and other Store apps as "Other apps". Window and tab titles are never saved;
  - the session in progress, in its own file (`session.json`): task, preset, goal, time, the detour counts above, the apps and well-known sites you allowed for that session, and a timeline of statuses and their lengths. This lets a crash, a restart or an update resume it;
  - a copy of the main file (`state.json`, everything above except the session) as it was before the last save (`state.json.bak`) and, if the main file is ever damaged, that file kept aside (`state.corrupt-….json`) instead of overwritten;
  - only while Network Block is on, a note of what is blocked (`shield_receipt.json`); and, while Windows shows the administrator prompt to turn it on, the list being applied (`shield_pending_plan.json`), deleted right after (it can stay if pop_OUT is closed during that prompt).

  Microsoft Edge WebView2, which draws the app's window, keeps its own working files in `%LOCALAPPDATA%\io.github.adnanbkz.popout`.
- **For how long:** statistics cover the last 60 days on which you focused; older days are dropped. `session.json` is deleted when the session ends. If pop_OUT next opens more than an hour after the session was last saved, the session is added to your statistics and the file is deleted. The note of the block is deleted when the block is removed. `state.json.bak` is replaced at every save; a damaged file kept aside stays until you delete it.
- **To delete it:** Insights → **Reset local history** deletes the statistics and the recent task names; the older copy in `state.json.bak` goes at the next save, for example when you start a session or change a setting. Uninstalling can leave the data behind: see [Deleting your data](#deleting-your-data).
- **Permissions and changes to your PC, all optional:**
  - *Instant Shield* (on by default; pick *Nudges only* in Presets to turn it off): during a session, when you open an app or site on your preset's *Blocked* list, pop_OUT minimizes that window, or asks the app to close if you turned on *Close blocked apps* (a browser is only minimized), and brings your work window back to the front.
  - *Network Block* (Strict mode): with your administrator consent, it adds temporary lines to the Windows *hosts* file and firewall rules to block the sites and addresses you chose. While they're on, a copy of your previous hosts file is kept next to it (`hosts.pop_out.bak`) and deleted with them. pop_OUT removes them when the session ends or when you quit, and the restore buttons in Presets, Settings and the tray menu remove them at any time. If pop_OUT closes unexpectedly or the PC restarts, it removes them the next time it opens, unless it resumes that same session, which keeps the block until the session ends. Uninstalling, or running `pop-out-windows.exe --clear-shield`, removes them too.
  - *Start pop_OUT automatically when Windows starts*: adds a `pop_OUT` value under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`; pop_OUT then starts in the tray.
  - *Keyboard shortcuts* (off by default): registered with Windows' `RegisterHotKey`, so pop_OUT only learns that one of its own key combinations was pressed, never any other key.
  - *Windows notifications*: with the desktop pet hidden, nudges and good news come as Windows notifications, and a nudge can name the page you're on. pop_OUT removes a nudge when you answer it, go back to work, pause, stop, quit, reach your goal or show the desktop pet again. An Instant Shield notice stays when you go back to work: it goes when you answer it, pause, stop or quit, reach your goal or show the pet again, when a new nudge replaces it, or when Windows drops it. Windows drops nudges from its notification center after 10 minutes, other messages after an hour, and all of them when the PC restarts.

### Linux

- **Reads:**
  - the app ID (Wayland) or window class (X11) of the active window and of your other open windows, so the app picker can offer them. The list of open windows is only shown, never saved;
  - on X11, the active window's process ID, only to recognise pop_OUT's own window;
  - the names and icons of installed apps, from their local `.desktop` files;
  - whether you're away (no keyboard or mouse input for the delay you chose) and whether the screen is locked.

  On Wayland the compositor also sends window titles; pop_OUT drops them unread. It never reads URLs or what you type.
- **Keeps,** in the app's local storage (usually `~/.local/share/io.github.adnanbkz.popout`):
  - settings (language, duration, reminders, away delay) and your presets with their app lists;
  - the session in progress: task name, time left, its app list, how many times you drifted and your longest focus stretch, so closing the app doesn't lose it;
  - today's focus minutes: only today's total, no history.
- **For how long:** the session is deleted when it ends. Only one day's total is kept: on a new day it starts again from zero.
- **To delete it:** the folder can stay after uninstalling: see [Deleting your data](#deleting-your-data).
- **Permissions:** no special permissions. It asks your desktop, on your computer only, for the active and open windows (Wayland or X11) and how long you've been idle, and uses the local D-Bus buses to show notifications, keep a single copy running and notice when the screen is locked.

### Android *(not in Google Play yet)*

- **Reads:**
  - which app is in front (Usage access), so the timer knows when you're in your work apps and the pet can nudge you. Without Usage access, sessions run as a clearly labelled timer only;
  - the apps on your phone that have a launcher icon (their names and icons), so you can pick them for a profile;
  - whether the screen is on, so the timer pauses while it's off.
- **Keeps,** in the app's private storage:
  - settings, profiles and imported pets;
  - daily focus history: focus minutes, finished sessions, how many times a shield stepped in, and how many times each app *on your Distractions lists* (and, in a profile set to *Nudge*, on its *Blocked Apps* list) pulled you away; and a summary of your last session (task name, time and counts);
  - while a session runs, that session (task, profile, progress, the name of the app in front and the app you allowed once), so it survives Android closing the app or a restart.
- **For how long:** the history is kept for 90 days; older days are deleted automatically. The running session is cleared when it ends.
- **To delete it:** Settings → **Delete focus history** deletes the history and the last session summary. Uninstalling deletes everything. Android's cloud backup is turned off for pop_OUT.
- **Permissions:**
  - *Usage access*: to see which app is open.
  - *Display over other apps*: to show the floating pet and, with App Shield, to bring pop_OUT back when you open a blocked app.
  - *Notifications*: for the session notice, with buttons to take a break, resume or end, and for nudges when the pet can't be shown.
  - *Foreground service*: keeps the session timer running while you use other apps; it shows as the session notice.
  - *VPN*, only for Full Shield: a VPN that stays on your phone. The app has no internet permission and sends no traffic anywhere; it only takes the apps you chose offline or, in a profile without blocked apps, blocks the addresses you chose.
  - *Vibration*: for short taps you can feel.

### iOS *(not in the App Store yet)*

- **Reads:** nothing about which apps you use. With Screen Time, Apple gives pop_OUT anonymous tokens for the apps you choose, so it never learns which apps they are.
- **Keeps,** in the app's private storage:
  - settings, profiles (each with its own Screen Time picks, kept as Apple's anonymous tokens) and imported pets;
  - daily focus statistics (focus time and sessions) and a summary of your last session (task name and time);
  - the session in progress (task name, goal and time), so it survives iOS closing the app.

  If the data file is ever damaged, it is kept aside instead of overwritten, up to the three newest copies.
- **For how long:** statistics stay until you reset them or uninstall. Stopping or finishing a session removes it.
- **To delete it:** Settings → **Reset statistics** erases the statistics and the last session summary. Press and hold an imported pet in Pets to delete it. Uninstalling deletes everything, damaged copies included.
- **Permissions:**
  - *Screen Time*: to shield the apps you chose. A small Screen Time monitor that iOS runs puts the shields back when a break ends and lifts them when the session ends, even if pop_OUT is closed.
  - *Notifications* and *Live Activities*: to show the timer, with buttons on the Lock Screen to take a break, resume or end the session, and to offer "5-min break" and "Another round" when a session ends.

### Website and demo

- The website and the downloads are hosted on GitHub, which may log technical data such as IP addresses ([GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)). The website itself loads no fonts, scripts or images from anywhere else.
- If you pick a language on the website or in the demo, your browser remembers that one choice (`popout.lang`, in its local storage) so your next visit opens in it; clearing the site's data in your browser removes it. They save nothing else and set no cookies.
- To point you to the right download, the page checks which system your browser reports (Windows, Mac, Linux, ChromeOS, Android or iOS); that is never saved or sent.
- On a phone, **Share this page** opens your phone's own share menu. The page itself sends nothing.

## Things outside pop_OUT

- **Stores.** The Chrome Web Store, Firefox Add-ons, Google Play and the App Store have their own privacy policies.
- **Windows installer.** If your PC doesn't have Microsoft Edge WebView2, the installer downloads it from Microsoft. The app itself never goes online.
- **Your system.** Notifications are shown by your operating system, which may keep them in its notification list. Backups you make of your device (for example an iCloud backup of your iPhone, or a backup tool on your computer) can include pop_OUT's files, like any app's data.

## Deleting your data

In the browser, on Android and on iOS, uninstalling pop_OUT deletes everything it saved. On Windows and Linux the data folder can stay after uninstalling. To remove it, delete the `io.github.adnanbkz.popout` folders in `%APPDATA%` and `%LOCALAPPDATA%` on Windows, or in `~/.local/share` on Linux. If you used the `.msi` or the portable `.exe` and turned on *Start pop_OUT automatically when Windows starts*, turn it off before you uninstall or delete the app, or delete the `pop_OUT` value under `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run` afterwards. Each app's section above also says what you can delete from inside the app.

## Children

pop_OUT collects no personal data from anyone, including children.

## Changes and contact

Any change to this policy is published in this file with a new date, and the full history is in the repository. Questions: [open an issue on GitHub](https://github.com/adnanbkz/pop_OUT/issues).

---

# Política de privacidad

*Última actualización: 13 de diciembre de 2026*

pop_OUT es un compañero de concentración gratuito y de código abierto. **No recoge, envía, vende ni comparte ningún dato.** No hay cuenta, servidor, analíticas, publicidad ni seguimiento, y ninguna de las apps hace peticiones de red. Todo lo que pop_OUT sabe se queda en tu dispositivo, y puedes borrarlo cuando quieras.

Esta política cubre todas las apps de pop_OUT: la extensión del navegador, las apps de Windows y Linux, las de Android e iOS, y la web con su demo. El código es público, así que puedes comprobar cada afirmación: [github.com/adnanbkz/pop_OUT](https://github.com/adnanbkz/pop_OUT).

## En resumen

- pop_OUT solo lee lo que necesita para saber si estás en tu tarea: la pestaña o la app activa, y si estás ausente. Lo lee en tu dispositivo y nunca lo envía a ningún sitio.
- No guarda historial de navegación, títulos de ventana ni las teclas que pulsas en otras apps. Cuando una app cuenta distracciones, solo guarda el nombre de la app o la web y cuántas veces, como se explica abajo.
- Cada app guarda tus ajustes y algunas cifras de foco en tu dispositivo. La sesión en curso se borra al terminar (la extensión del navegador guarda una terminada, sin nombres de webs, hasta que empiezas otra o reinicias el navegador).
- Al desinstalar se borra todo, salvo en Windows y Linux, donde la carpeta de datos puede quedarse (ver [Borrar tus datos](#borrar-tus-datos)).

## Qué lee, guarda y borra cada app

### Extensión del navegador (Chrome, Edge, Brave, Firefox)

- **Lee, mientras hay una sesión:** la dirección de la pestaña activa, para compararla con tu preset; si la ventana del navegador está delante; y si estás inactivo. El popup también lee la dirección de la pestaña activa cada vez que lo abres, y *Probar el pop-up en la pestaña actual* en Ajustes lee las direcciones de las pestañas de tu ventana, para mostrar la prueba en la última página web que usaste. Ninguno de los dos las guarda. No puede ver las ventanas de incógnito o privadas salvo que lo permitas en los ajustes de extensiones del navegador.
- **Guarda,** en el almacenamiento local de la extensión en este dispositivo (nunca se sincroniza):
  - tus ajustes, presets y mascotas importadas, el preset y la duración que usaste la última vez, y si cerraste la tarjeta de bienvenida y el aviso de incógnito;
  - la sesión en curso: tarea, objetivo y tiempo. Mientras dura, también guarda los nombres de las webs que te distraen y cuántas veces las abres, para que la mascota te avise de una a la que vuelves una y otra vez; las webs que permitiste solo para esta sesión; y en qué pestaña trabajaste por última vez (solo su número, nunca lo que contiene), para «Llévame de vuelta»;
  - totales diarios para la gráfica de 7 días del popup: tiempo de foco, sesiones, objetivos cumplidos, avisos y regresos. Solo números, nunca nombres de webs ni tareas.
- **Durante cuánto tiempo:** los nombres de webs, las webs permitidas en la sesión y la pestaña de trabajo se borran al cumplir el objetivo o al parar. Al parar se borra la sesión; una sesión terminada se borra la próxima vez que se abre el navegador. Los totales diarios se guardan 14 días, y los días más antiguos se borran solos.
- **Para borrarlo:** Ajustes → General → **Borrar totales diarios** borra los totales. Al quitar la extensión se borra todo lo que guardó.
- **Permisos:**
  - *Pestañas* y *acceso a sitios*: para ver la dirección de la pestaña activa y dibujar tu mascota en la página.
  - *Inactividad*: para pausar cuando te alejas.
  - *Alarmas*: para despertar solo cuando toca algo (el siguiente minuto del temporizador, un aviso, el final de un descanso) en vez de estar siempre en marcha.
  - *Notificaciones*: un mensaje cuando la mascota no se puede dibujar en una página, o cuando cumples el objetivo o un hito con el navegador en segundo plano.
  - *Scripting*: para poner el pequeño script de la mascota en la página en la que estás cuando aparece. Ese script solo dibuja la mascota y su bocadillo, y escucha la tecla Esc para cerrarlo; no lee lo que hay en la página.
  - *Almacenamiento*: para guardar en tu dispositivo los datos de arriba.

### Windows

- **Lee:**
  - el nombre de la app que está delante y el título de su ventana, solo en memoria. El título le dice qué web está abierta en una pestaña;
  - si estás inactivo; cuándo tu PC entra en suspensión, se reactiva o se desbloquea; y, solo mientras una sesión está inactiva, si el ratón se ha movido (sí o no: sin posición ni teclas);
  - si el PC está bloqueado, si hay una presentación o si tienes delante una app o un juego a pantalla completa (la señal de «ocupado» de Windows), para que las buenas noticias esperen;
  - cuando añades apps a un perfil, las apps que están abiertas en ese momento, para mostrarlas en el selector. Esa lista no se guarda.
- **Guarda,** en tu carpeta de usuario (`%APPDATA%\io.github.adnanbkz.popout`):
  - ajustes, perfiles, mascotas (con las imágenes importadas) y tus últimas cinco tareas (el nombre que escribiste, el perfil y la duración), para que el cuadro de tarea te las sugiera y la bandeja pueda volver a empezar las tres últimas;
  - estadísticas diarias de foco: minutos, sesiones terminadas, avisos y cuántas veces algo te distrajo. Cada distracción se cuenta con el nombre del programa (por ejemplo Discord), una web conocida (por ejemplo YouTube) o una entrada de tus propias listas. Cualquier otra página cuenta como «Otros sitios web», y las demás apps de la Store como «Otras apps». Los títulos de ventanas y pestañas nunca se guardan;
  - la sesión en curso, en su propio archivo (`session.json`): tarea, perfil, objetivo, tiempo, los recuentos de distracciones de arriba, las apps y webs conocidas que permitiste en esa sesión, y una línea de tiempo de estados y su duración. Así se puede retomar tras un cierre inesperado, un reinicio o una actualización;
  - una copia del archivo principal (`state.json`, todo lo de arriba salvo la sesión) tal como estaba antes del último guardado (`state.json.bak`) y, si el archivo principal se daña, ese archivo apartado (`state.corrupt-….json`) en lugar de sobrescrito;
  - solo mientras el Bloqueo de red está activo, una nota de lo que está bloqueado (`shield_receipt.json`); y, mientras Windows muestra la petición de administrador para activarlo, la lista que se aplica (`shield_pending_plan.json`), que se borra justo después (puede quedarse si pop_OUT se cierra durante esa petición).

  Microsoft Edge WebView2, que dibuja la ventana de la app, guarda sus propios archivos de trabajo en `%LOCALAPPDATA%\io.github.adnanbkz.popout`.
- **Durante cuánto tiempo:** las estadísticas cubren los últimos 60 días en los que te concentraste; los días más antiguos se borran. `session.json` se borra al terminar la sesión. Si pop_OUT se vuelve a abrir más de una hora después de guardar la sesión por última vez, la sesión se suma a tus estadísticas y el archivo se borra. La nota del bloqueo se borra al quitar el bloqueo. `state.json.bak` se reemplaza en cada guardado; un archivo dañado apartado se queda hasta que lo borres.
- **Para borrarlo:** Resumen → **Reiniciar historial local** borra las estadísticas y los nombres de tareas recientes; la copia anterior de `state.json.bak` se borra en el siguiente guardado, por ejemplo al empezar una sesión o cambiar un ajuste. Al desinstalar pueden quedar datos: ver [Borrar tus datos](#borrar-tus-datos).
- **Permisos y cambios en tu PC, todos opcionales:**
  - *Escudo instantáneo* (activado por defecto; elige *Solo avisos* en Perfiles para quitarlo): durante una sesión, si abres una app o una web de la lista *Bloqueadas* de tu perfil, pop_OUT minimiza esa ventana, o le pide a la app que se cierre si activaste *Cerrar apps al bloquear* (un navegador solo se minimiza), y vuelve a poner delante tu ventana de trabajo.
  - *Bloqueo de red* (modo estricto): con tu permiso de administrador añade líneas temporales al archivo *hosts* de Windows y reglas al cortafuegos para bloquear las webs y direcciones que elegiste. Mientras están activas, se guarda una copia de tu archivo hosts anterior junto a él (`hosts.pop_out.bak`), que se borra con ellas. pop_OUT las quita al terminar la sesión o al salir, y los botones de restaurar de Perfiles, Ajustes y el menú de la bandeja las quitan en cualquier momento. Si pop_OUT se cierra de forma inesperada o el PC se reinicia, las quita la próxima vez que se abre, salvo que retome esa misma sesión, que mantiene el bloqueo hasta que termina. Desinstalar, o ejecutar `pop-out-windows.exe --clear-shield`, también las quita.
  - *Iniciar pop_OUT automáticamente con Windows*: añade un valor `pop_OUT` en `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`; pop_OUT arranca entonces en la bandeja.
  - *Atajos de teclado* (desactivados por defecto): se registran con `RegisterHotKey` de Windows, así que pop_OUT solo sabe que se pulsó una de sus propias combinaciones, nunca otras teclas.
  - *Notificaciones de Windows*: con la mascota de escritorio oculta, los avisos y las buenas noticias llegan como notificaciones de Windows, y un aviso puede nombrar la página en la que estás. pop_OUT quita un aviso cuando lo respondes, vuelves al trabajo, pausas, paras, sales, cumples el objetivo o vuelves a mostrar la mascota de escritorio. Un aviso del Escudo instantáneo se queda aunque vuelvas al trabajo: se va cuando lo respondes, pausas, paras o sales, cumples el objetivo o vuelves a mostrar la mascota, cuando un aviso nuevo lo sustituye o cuando Windows lo quita. Windows quita los avisos de su centro de notificaciones a los 10 minutos, los demás mensajes a la hora, y todos al reiniciar el PC.

### Linux

- **Lee:**
  - el ID de app (Wayland) o la clase de ventana (X11) de la ventana activa y de tus otras ventanas abiertas, para que el selector de apps te las ofrezca. La lista de ventanas abiertas solo se muestra, nunca se guarda;
  - en X11, el ID de proceso de la ventana activa, solo para reconocer la ventana de pop_OUT;
  - los nombres e iconos de las apps instaladas, de sus archivos `.desktop` locales;
  - si estás ausente (sin usar teclado ni ratón durante el tiempo que elegiste) y si la pantalla está bloqueada.

  En Wayland el compositor también envía los títulos de las ventanas; pop_OUT los descarta sin leerlos. Nunca lee direcciones ni lo que escribes.
- **Guarda,** en el almacenamiento local de la app (normalmente `~/.local/share/io.github.adnanbkz.popout`):
  - ajustes (idioma, duración, recordatorios, tiempo de ausencia) y tus perfiles con sus listas de apps;
  - la sesión en curso: tarea, tiempo restante, su lista de apps, cuántas veces te distrajiste y tu racha de foco más larga, para no perderla al cerrar la app;
  - los minutos de foco de hoy: solo el total de hoy, sin historial.
- **Durante cuánto tiempo:** la sesión se borra al terminar. Solo se guarda el total de un día: en un día nuevo vuelve a empezar desde cero.
- **Para borrarlo:** la carpeta puede quedarse tras desinstalar: ver [Borrar tus datos](#borrar-tus-datos).
- **Permisos:** no necesita permisos especiales. Pide a tu escritorio, solo en tu ordenador, la ventana activa y las abiertas (Wayland o X11) y cuánto tiempo llevas inactivo, y usa los buses D-Bus locales para mostrar notificaciones, mantener una sola copia abierta y saber cuándo se bloquea la pantalla.

### Android *(aún no está en Google Play)*

- **Lee:**
  - qué app está delante (acceso de uso), para que el temporizador sepa cuándo estás en tus apps de trabajo y la mascota pueda avisarte. Sin acceso de uso, las sesiones funcionan como un simple temporizador, indicado claramente;
  - las apps de tu teléfono que tienen icono en el menú de apps (su nombre e icono), para que puedas elegirlas en un perfil;
  - si la pantalla está encendida, para que el temporizador se pause mientras está apagada.
- **Guarda,** en el almacenamiento privado de la app:
  - ajustes, perfiles y mascotas importadas;
  - historial diario de foco: minutos de foco, sesiones terminadas, cuántas veces actuó un escudo y cuántas veces te distrajo cada app *de tus listas de Distracciones* (y, en un perfil con *Aviso*, de su lista de *Apps Bloqueadas*); y un resumen de tu última sesión (tarea, tiempo y recuentos);
  - mientras hay una sesión en curso, esa sesión (tarea, perfil, progreso, el nombre de la app que está delante y la app que permitiste una vez), para que sobreviva a que Android cierre la app o a un reinicio.
- **Durante cuánto tiempo:** el historial se guarda 90 días; los días más antiguos se borran solos. La sesión en curso se borra al terminar.
- **Para borrarlo:** Ajustes → **Borrar historial de foco** borra el historial y el resumen de la última sesión. Al desinstalar se borra todo. La copia de seguridad en la nube de Android está desactivada para pop_OUT.
- **Permisos:**
  - *Acceso de uso*: para ver qué app está abierta.
  - *Mostrar sobre otras apps*: para la mascota flotante y, con el Escudo Apps, para volver a pop_OUT cuando abres una app bloqueada.
  - *Notificaciones*: para el aviso de sesión, con botones para descansar, seguir o terminar, y para los avisos cuando la mascota no se puede mostrar.
  - *Servicio en primer plano*: mantiene el temporizador de la sesión mientras usas otras apps; se ve como el aviso de sesión.
  - *VPN*, solo para el Escudo Total: una VPN que se queda en tu teléfono. La app no tiene permiso de internet y no envía tráfico a ningún sitio; solo deja sin conexión las apps que elegiste o, en un perfil sin apps bloqueadas, bloquea las direcciones que elegiste.
  - *Vibración*: para pequeños toques que notas en la mano.

### iOS *(aún no está en la App Store)*

- **Lee:** nada sobre qué apps usas. Con Tiempo de uso, Apple da a pop_OUT identificadores anónimos de las apps que eliges, así que nunca sabe cuáles son.
- **Guarda,** en el almacenamiento privado de la app:
  - ajustes, perfiles (cada uno con sus apps elegidas en Tiempo de uso, guardadas como identificadores anónimos de Apple) y mascotas importadas;
  - estadísticas diarias de foco (tiempo de foco y sesiones) y un resumen de tu última sesión (tarea y tiempo);
  - la sesión en curso (tarea, objetivo y tiempo), para que sobreviva a que iOS cierre la app.

  Si el archivo de datos se daña, se aparta en lugar de sobrescribirse, hasta las tres copias más recientes.
- **Durante cuánto tiempo:** las estadísticas se quedan hasta que las restableces o desinstalas. Al parar o terminar una sesión, se borra.
- **Para borrarlo:** Ajustes → **Restablecer estadísticas** borra las estadísticas y el resumen de la última sesión. Una mascota importada se elimina manteniéndola pulsada en Mascotas. Al desinstalar se borra todo, también las copias dañadas.
- **Permisos:**
  - *Tiempo de uso*: para bloquear las apps que elegiste. Un pequeño monitor de Tiempo de uso que ejecuta iOS vuelve a poner los bloqueos cuando acaba un descanso y los quita al terminar la sesión, aunque pop_OUT esté cerrado.
  - *Notificaciones* y *Actividades en directo*: para mostrar el temporizador, con botones en la pantalla de bloqueo para descansar, seguir o terminar la sesión, y para ofrecer «Pausa de 5 min» y «Otra ronda» al terminar una sesión.

### Web y demo

- La web y las descargas están alojadas en GitHub, que puede registrar datos técnicos como direcciones IP ([declaración de privacidad de GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)). La web no carga fuentes, scripts ni imágenes de ningún otro sitio.
- Si eliges un idioma en la web o en la demo, tu navegador recuerda esa única elección (`popout.lang`, en su almacenamiento local) para abrir tu próxima visita en ese idioma; al borrar los datos del sitio en tu navegador, desaparece. No guardan nada más ni usan cookies.
- Para señalarte la descarga adecuada, la página mira qué sistema indica tu navegador (Windows, Mac, Linux, ChromeOS, Android o iOS); eso nunca se guarda ni se envía.
- En un teléfono, **Compartir esta página** abre el menú de compartir de tu teléfono. La página no envía nada por sí misma.

## Cosas fuera de pop_OUT

- **Tiendas.** Chrome Web Store, Firefox Add-ons, Google Play y App Store tienen sus propias políticas de privacidad.
- **Instalador de Windows.** Si tu PC no tiene Microsoft Edge WebView2, el instalador lo descarga de Microsoft. La app nunca se conecta a internet.
- **Tu sistema.** Las notificaciones las muestra tu sistema operativo, que puede guardarlas en su lista de notificaciones. Las copias de seguridad que hagas de tu dispositivo (por ejemplo, la copia de tu iPhone en iCloud o una herramienta de copias en tu ordenador) pueden incluir los archivos de pop_OUT, como los de cualquier app.

## Borrar tus datos

En el navegador, en Android y en iOS, al desinstalar pop_OUT se borra todo lo que guardó. En Windows y Linux la carpeta de datos puede quedarse tras desinstalar. Para quitarla, borra las carpetas `io.github.adnanbkz.popout` de `%APPDATA%` y `%LOCALAPPDATA%` en Windows, o de `~/.local/share` en Linux. Si usaste el `.msi` o el `.exe` portable y activaste *Iniciar pop_OUT automáticamente con Windows*, desactívalo antes de desinstalar o borrar la app, o borra después el valor `pop_OUT` en `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run`. La sección de cada app explica además qué puedes borrar desde dentro de la app.

## Menores

pop_OUT no recoge datos personales de nadie, incluidos menores.

## Cambios y contacto

Cualquier cambio en esta política se publica en este archivo con una fecha nueva, y el historial completo está en el repositorio. Preguntas: [abre una issue en GitHub](https://github.com/adnanbkz/pop_OUT/issues).
