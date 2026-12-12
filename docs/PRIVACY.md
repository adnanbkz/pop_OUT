# Privacy policy

*Last updated: 12 December 2026* · [Español](#política-de-privacidad)

pop_OUT is a free, open-source focus companion. **It does not collect, send, sell or share any data.** There is no account, server, analytics, advertising or tracking. Everything pop_OUT knows stays on your device, and you can delete it at any time.

This policy covers every pop_OUT app: the browser extension, the Windows and Linux apps, the Android and iOS apps, and the website. The source code is public, so you can check every statement here: [github.com/adnanbkz/pop_OUT](https://github.com/adnanbkz/pop_OUT).

## What pop_OUT reads, and what it saves

pop_OUT needs to know whether you're on something that belongs to your task, so it reads a few things **on your device only**:

| App | What it reads while a session runs | What it saves on your device |
|---|---|---|
| **Browser extension** (Chrome, Edge, Brave, Firefox) | The address of the active tab, to compare it with your preset. Whether you're idle. | Your settings, presets, imported pets and the session in progress (task name, goal and time), in the browser's local extension storage. It doesn't keep a browsing history. Stopping a session deletes it. |
| **Windows** | The name of the active app and its window title, kept only in memory. The title tells it which site is open in a browser tab. Whether you're idle. | Settings, presets, pets and daily focus statistics: minutes, and how many times each app or site *on your lists* pulled you away. Stored in your user folder (`%APPDATA%`). Window titles are never saved. |
| **Linux** | The app ID or window class and process ID of the active window. Never window titles, URLs or text. | Settings and your app lists, stored by the app on your computer. |
| **Android** *(coming soon)* | Which app is in the foreground (Usage access), so it can pause the timer when you leave your work apps. | Settings, profiles, pets and daily focus statistics, in the app's private storage. |
| **iOS** *(coming soon)* | Nothing directly. With Screen Time, Apple gives pop_OUT anonymous tokens for the apps you choose, so it never learns which apps they are. | Settings, profiles, pets and daily focus statistics, in the app's private storage. |

## Permissions, and why

- **Browser extension:**
  - *Tabs* and *site access*: to see the active tab's address and to draw your pet on the page.
  - *Idle*: to pause when you step away.
  - *Alarms*: to wake up once a minute instead of running all the time.
  - *Notifications*: a fallback message when the pet can't be drawn on a page.
  - *Storage*: to keep your settings on your device.
- **Windows, optional Focus Shield:** with your administrator consent it adds temporary entries to the Windows *hosts* file and firewall to block the sites and addresses you chose. pop_OUT removes them when the session ends. Emergency Restore removes them at any time.
- **Android:**
  - *Usage access*: to see which app is open.
  - *Display over other apps*: to show the floating pet.
  - *Notifications*: for the session notice.
  - *VPN*, only for Full Shield: a VPN that stays on your phone. The app has no internet permission and sends no traffic anywhere; it only blocks the apps and addresses you chose.
- **iOS:**
  - *Screen Time*: to shield the apps you chose.
  - *Notifications* and *Live Activities*: to show the timer.

## Things outside pop_OUT

- **Downloads and website.** The website and the downloads are hosted on GitHub, which may log technical data such as IP addresses ([GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)). The website itself loads no fonts, scripts or images from anywhere else.
- **Stores.** The Chrome Web Store, Firefox Add-ons, Google Play and the App Store have their own privacy policies.
- **Windows installer.** If your PC doesn't have Microsoft Edge WebView2, the installer downloads it from Microsoft. The app itself never goes online.

## Deleting your data

In the browser, on Android and on iOS, uninstalling pop_OUT deletes everything it saved. On Windows and Linux the settings folder can stay after uninstalling. To remove it, delete the `io.github.adnanbkz.popout` folders in `%APPDATA%` and `%LOCALAPPDATA%` on Windows, or in `~/.local/share` on Linux. The Windows app can also reset its statistics from the Insights screen.

## Children

pop_OUT collects no personal data from anyone, including children.

## Changes and contact

Any change to this policy is published in this file with a new date, and the full history is in the repository. Questions: [open an issue on GitHub](https://github.com/adnanbkz/pop_OUT/issues).

---

# Política de privacidad

*Última actualización: 12 de diciembre de 2026*

pop_OUT es un compañero de concentración gratuito y de código abierto. **No recoge, envía, vende ni comparte ningún dato.** No hay cuenta, servidor, analíticas, publicidad ni seguimiento. Todo lo que pop_OUT sabe se queda en tu dispositivo, y puedes borrarlo cuando quieras.

Esta política cubre todas las apps de pop_OUT: la extensión del navegador, las apps de Windows y Linux, las de Android e iOS, y la web. El código es público, así que puedes comprobar cada afirmación: [github.com/adnanbkz/pop_OUT](https://github.com/adnanbkz/pop_OUT).

## Qué lee pop_OUT y qué guarda

pop_OUT necesita saber si estás en algo que pertenece a tu tarea, así que lee algunas cosas **solo en tu dispositivo**:

| App | Qué lee mientras hay una sesión | Qué guarda en tu dispositivo |
|---|---|---|
| **Extensión** (Chrome, Edge, Brave, Firefox) | La dirección de la pestaña activa, para compararla con tu perfil. Si estás inactivo. | Tus ajustes, perfiles, mascotas importadas y la sesión en curso (tarea, objetivo y tiempo), en el almacenamiento local de la extensión. No guarda historial de navegación. Al parar la sesión, se borra. |
| **Windows** | El nombre de la app activa y el título de su ventana, solo en memoria. El título le dice qué web está abierta en una pestaña. Si estás inactivo. | Ajustes, perfiles, mascotas y estadísticas diarias: minutos, y cuántas veces cada app o web *de tus listas* te distrajo. Se guardan en tu carpeta de usuario (`%APPDATA%`). Los títulos de ventana nunca se guardan. |
| **Linux** | El ID de app o la clase de ventana y el ID de proceso de la ventana activa. Nunca títulos, direcciones ni texto. | Ajustes y tus listas de apps, guardados por la app en tu ordenador. |
| **Android** *(próximamente)* | Qué app está en primer plano (acceso de uso), para pausar el temporizador cuando sales de tus apps de trabajo. | Ajustes, perfiles, mascotas y estadísticas diarias, en el almacenamiento privado de la app. |
| **iOS** *(próximamente)* | Nada directamente. Con Tiempo de uso, Apple da a pop_OUT identificadores anónimos de las apps que eliges, así que nunca sabe cuáles son. | Ajustes, perfiles, mascotas y estadísticas diarias, en el almacenamiento privado de la app. |

## Permisos y para qué sirven

- **Extensión:**
  - *Pestañas* y *acceso a sitios*: para ver la dirección de la pestaña activa y dibujar tu mascota en la página.
  - *Inactividad*: para pausar cuando te alejas.
  - *Alarmas*: para despertar una vez por minuto en vez de estar siempre en marcha.
  - *Notificaciones*: un mensaje de respaldo cuando la mascota no se puede dibujar en una página.
  - *Almacenamiento*: para guardar tus ajustes en tu dispositivo.
- **Windows, Escudo de foco opcional:** con tu permiso de administrador añade entradas temporales al archivo *hosts* y al cortafuegos de Windows para bloquear las webs y direcciones que elegiste. pop_OUT las quita al terminar la sesión. La Restauración de emergencia las quita en cualquier momento.
- **Android:**
  - *Acceso de uso*: para ver qué app está abierta.
  - *Mostrar sobre otras apps*: para la mascota flotante.
  - *Notificaciones*: para el aviso de sesión.
  - *VPN*, solo para el Escudo completo: una VPN que se queda en tu teléfono. La app no tiene permiso de internet y no envía tráfico a ningún sitio; solo bloquea las apps y direcciones que elegiste.
- **iOS:**
  - *Tiempo de uso*: para bloquear las apps que elegiste.
  - *Notificaciones* y *Actividades en directo*: para mostrar el temporizador.

## Cosas fuera de pop_OUT

- **Descargas y web.** La web y las descargas están alojadas en GitHub, que puede registrar datos técnicos como direcciones IP ([declaración de privacidad de GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)). La web no carga fuentes, scripts ni imágenes de ningún otro sitio.
- **Tiendas.** Chrome Web Store, Firefox Add-ons, Google Play y App Store tienen sus propias políticas.
- **Instalador de Windows.** Si tu PC no tiene Microsoft Edge WebView2, el instalador lo descarga de Microsoft. La app nunca se conecta a internet.

## Borrar tus datos

En el navegador, en Android y en iOS, al desinstalar pop_OUT se borra todo lo que guardó. En Windows y Linux la carpeta de ajustes puede quedarse tras desinstalar. Para quitarla, borra las carpetas `io.github.adnanbkz.popout` de `%APPDATA%` y `%LOCALAPPDATA%` en Windows, o de `~/.local/share` en Linux. La app de Windows también puede reiniciar sus estadísticas desde la pantalla Estadísticas.

## Menores

pop_OUT no recoge datos personales de nadie, incluidos menores.

## Cambios y contacto

Cualquier cambio en esta política se publica en este archivo con una fecha nueva, y el historial completo está en el repositorio. Preguntas: [abre una issue en GitHub](https://github.com/adnanbkz/pop_OUT/issues).
