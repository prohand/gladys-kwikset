# Kwikset

Controle sus cerraduras inteligentes Kwikset (Halo, Aura y otros modelos Wi-Fi) desde Gladys: bloqueo, desbloqueo, estado del pestillo y nivel de batería.

La integración usa la **nube de Kwikset**, como la aplicación Kwikset y la integración de Home Assistant: las cerraduras Kwikset no tienen API local. Se necesita conexión a Internet, y el servicio Kwikset está disponible en Estados Unidos y Canadá.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Kwikset** y pulse **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

1. Abra la pestaña **Configuración** de la integración.
2. Escriba el **correo** y la **contraseña** de su cuenta Kwikset (la de la aplicación Kwikset) y **guarde**.
3. Pulse **Iniciar sesión**. Kwikset envía un **código de verificación** por SMS (o por correo si su teléfono no está verificado).
4. Escriba el código en **Validar el código** y confirme. El estado pasa a «conectado».
5. Abra la pestaña **Descubrimiento** y añada sus cerraduras.

La sesión se conserva: no hace falta un código nuevo cuando Gladys se reinicia. Si Kwikset cierra la sesión (contraseña cambiada, cuenta desconectada), el estado lo indica: pulse de nuevo **Iniciar sesión**.

Ajustes opcionales:

- **Intervalo de actualización**: frecuencia de lectura de cada cerradura en la nube (60 a 900 segundos, 60 por defecto).
- **Umbral de batería baja**: nivel bajo el cual se activa el disparador «Batería baja» (20 % por defecto).

## Uso

Cada cerradura se convierte en un dispositivo de Gladys con dos funciones:

- **Cerradura**: bloqueada / desbloqueada, controlable desde el panel, la aplicación y las escenas (acción «Controlar un dispositivo»);
- **Batería**: nivel en porcentaje.

Tras una orden, Gladys muestra el nuevo estado al instante; las lecturas siguientes lo confirman cuando el pestillo se ha movido. Una cerradura atascada conserva su último estado conocido y activa el disparador descrito abajo.

## Escenas y paneles

**Disparadores de escena**

- **Cerradura accionada fuera de Gladys**: una cerradura se bloqueó, desbloqueó o atascó por teclado, llave, app Kwikset o bloqueo automático. Filtros: cerradura, nuevo estado. Variables: `state` (`locked`, `unlocked`, `jammed`) y `device_name`. Las órdenes enviadas por Gladys no lo activan, así que una escena nunca puede entrar en bucle.
- **Batería baja**: la batería de una cerradura bajó del umbral. Filtro: cerradura. Variables: `battery` y `device_name`.
- **Sesión de Kwikset caducada**: Kwikset rechazó la sesión, las cerraduras ya no se actualizan. Variable: `email`. Útil para recibir una notificación.

**Acciones de escena**

- **Bloquear todas las cerraduras Kwikset**: bloquea cada cerradura que aún no lo está. Salidas: `locked_count`, `failed_count`, `all_locked`.
- **Actualizar las cerraduras Kwikset**: lee cada cerradura ahora. Salidas: `all_locked`, `unlocked_count`, `jammed_count`, `lowest_battery` (-1 si se desconoce). Ejemplo: por la noche, actualizar y enviar una notificación si `all_locked` es falso.

**Widget de panel**

- **Cerraduras Kwikset**: número de cerraduras bloqueadas, batería más baja, una fila por cerradura (estado y batería, en color) y los botones **Bloquear todo** (con confirmación) y **Actualizar**.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-kwikset/issues).
