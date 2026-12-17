# HUB Técnicos (app Android para técnicos)

App de la plataforma de soporte **solo para técnicos**: ver sus tickets, tomar los que están sin asignar,
escribir en Seguimiento (con notas internas, pedir respuesta y fotos), cambiar el estado, resolver con la
solución y cambiar su contraseña. El admin sigue usando el dashboard web y los puntos su app (`mobile/`).

Usa la **misma API** que el dashboard (no hay cambios en el backend). Expo **SDK 58** (funciona con el Expo Go
actual de la App Store / Play Store).

## Organización del código (MVC + POO)

```
src/
  app/            Vistas: pantallas (expo-router). login, (app)/index (tickets), ticket/[id], perfil
  modelos/        Clases con las reglas: Ticket, Mensaje, Usuario
  servicios/      Clases que hablan con la API: ApiCliente, SesionServicio, TicketsServicio, MensajesServicio, FotosServicio
  controladores/  Coordinan cada pantalla: SesionControlador, ListaTickets, DetalleTicket, Chat
  vistas/         Componentes reutilizables y tema claro/oscuro (cada color claro tiene su par oscuro)
  constantes/     Categorías (igual que web y mobile)
```

## Probar en tu PC

```bash
cd equipo
npm install
cp .env.example .env      # y pon la IP de tu PC en EXPO_PUBLIC_API_URL
npx expo start            # escanea el QR con Expo Go (iPhone o Android), en la misma red Wi-Fi
npx expo start --web      # o pruébala en el navegador
```

El celular no es tu PC: en `.env` usa `http://IP-DE-TU-PC:3001/api`, no `localhost`.

## Generar el APK

1. Poner la URL pública de la API en `eas.json` (perfil `preview`, `EXPO_PUBLIC_API_URL`).
2. `npx eas-cli@latest login` (cuenta de Expo de la empresa).
3. `npx eas-cli@latest build -p android --profile preview`
4. Al terminar, EAS da un enlace para descargar el `.apk` e instalarlo en cada celular.

Para MultiRed, agregar `"EXPO_PUBLIC_COMPANY": "MULTIRED"` y su URL en el `env` del perfil.
