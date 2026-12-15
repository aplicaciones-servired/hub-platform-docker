import { Platform } from "react-native";
import { api } from "./api";

/**
 * Sube las fotos elegidas (en el celular o en el navegador) y devuelve sus nombres en el servidor.
 * La usan el formulario de reporte y el chat del ticket.
 */
export async function subirFotos(fotos: string[]): Promise<string[]> {
  const nombres: string[] = [];

  for (const fotoUri of fotos) {
    const formData = new FormData();
    // Si la foto viene como texto (data:image/...), se le inventa un nombre con su tipo
    const tipoData = fotoUri.match(/^data:image\/(png|jpe?g|webp)/)?.[1];
    const filename = tipoData
      ? `foto-${Date.now()}.${tipoData === "jpeg" ? "jpg" : tipoData}`
      : fotoUri.split("/").pop() || `foto-${Date.now()}.jpg`;

    if (fotoUri.startsWith("data:image/")) {
      // Foto pegada o elegida en el navegador: se convierte a archivo sin usar fetch
      const [metadata, base64] = fotoUri.split(",", 2);
      const mimeType = metadata.match(/^data:(.*?);base64$/)?.[1];
      if (!base64 || !mimeType) {
        throw new Error("No se pudo procesar la imagen pegada");
      }
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      formData.append("file", new Blob([bytes], { type: mimeType }), filename);
    } else if (Platform.OS === "web") {
      // En el navegador, las fotos que no son data: llegan como blob:, que sí está permitido
      const blob = await fetch(fotoUri).then((r) => r.blob());
      formData.append("file", blob, filename);
    } else {
      // En el celular, la foto es una URI file://...
      formData.append("file", {
        uri: fotoUri,
        name: filename,
        type: "image/jpeg",
      } as unknown as Blob);
    }

    const respuesta = await api.upload<{ key?: string; url?: string; filename?: string; name?: string }>(
      "/upload/incidente",
      formData
    );
    const guardado = respuesta.key || respuesta.filename || respuesta.url || respuesta.name;
    if (guardado) nombres.push(guardado);
  }

  return nombres;
}
