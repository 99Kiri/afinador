# Afinador de Guitarra Acústica (React Native + Expo)

Aplicación móvil para Android e iOS diseñada para apoyar o dejar el celular cerca de la guitarra acústica y afinar las **6 cuerdas en afinación estándar (`A4 = 440 Hz`)** en tiempo real.

## Cuerdas soportadas (Afinación Estándar)

| Cuerda | Nota | Nombre | Frecuencia objetivo |
| :--- | :---: | :--- | :---: |
| **6ª** | `6E` (`E2`) | Mi grave | `82.41 Hz` |
| **5ª** | `5A` (`A2`) | La | `110.00 Hz` |
| **4ª** | `4D` (`D3`) | Re | `146.83 Hz` |
| **3ª** | `3G` (`G3`) | Sol | `196.00 Hz` |
| **2ª** | `2B` (`B3`) | Si | `246.94 Hz` |
| **1ª** | `1E` (`E4`) | Mi agudo | `329.63 Hz` |

## Características principales

- **Motor DSP YIN en tiempo real (`expo-audio` PCM Stream):** Detecta con precisión sub-centésima la frecuencia fundamental incluso en las cuerdas graves (`6E` y `5A`) donde los armónicos suelen sonar más fuerte que la fundamental en micrófonos de celular.
- **Modo Automático y Modo Manual:**
  - **Automático:** Identifica automáticamente qué cuerda estás pulsando.
  - **Manual:** Tocá cualquier clavija (`6E`, `5A`, `4D`, `3G`, `2B`, `1E`) en el diagrama del clavijero 3+3 para fijar esa cuerda (ideal cuando una cuerda está nueva o muy floja).
- **Pensado para apoyar el celular cerca de la guitarra:**
  - Pantalla siempre encendida (`expo-keep-awake`) mientras afinás.
  - Alto contraste con aguja semicircular de `-50` a `+50 cents` e indicaciones claras (`↑ TENSAR CUERDA`, `↓ AFLOJAR CUERDA`, `✓ ¡CUERDA AFINADA!`).
  - Vibración háptica suave (`expo-haptics`) y marca `✓` al dejar cada cuerda afinada.

## Cómo probarlo al instante en tu celular (con Expo Go)

Como utiliza módulos oficiales de **Expo SDK 58**, podés probarlo directamente sin esperar compilación nativa:

1. Instalá **Expo Go** desde Google Play Store (Android) o App Store (iOS).
2. En tu computadora, instalá dependencias e iniciá el servidor:
   ```bash
   npm install
   npx expo start
   ```
3. Escaneá el código QR con Expo Go (Android) o la cámara (iOS).

## Cómo compilar el APK instalable para Android (o IPA para iOS)

El proyecto ya incluye [`eas.json`](./eas.json) con un perfil `preview` configurado para generar directamente un archivo `.apk` instalable:

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

Para compilación de producción (Google Play `.aab` / App Store `.ipa`):

```bash
npx eas-cli@latest build -p android --profile production
npx eas-cli@latest build -p ios --profile production
```
