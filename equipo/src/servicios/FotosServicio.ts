import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ApiCliente, ErrorApi } from "./ApiCliente";

/** Foto elegida en el celular, todavía sin subir */
export interface FotoLocal {
  uri: string;
  nombre: string;
  tipo: string;
}

const MAX_BYTES = 5 * 1024 * 1024; // la API no acepta fotos de más de 5 MB

/** Elegir, tomar, subir y ver fotos de los tickets */
export class FotosServicio {
  constructor(private readonly api: ApiCliente = ApiCliente.get()) {}

  /** Abre la galería (o la cámara) y devuelve las fotos elegidas */
  async elegir(desdeCamara: boolean, maximo: number): Promise<FotoLocal[]> {
    if (maximo <= 0) return [];
    const permiso = desdeCamara
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) {
      throw new Error(desdeCamara ? "Necesitamos permiso para usar la cámara." : "Necesitamos permiso para ver tus fotos.");
    }
    const opciones: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      quality: 0.6,
      allowsMultipleSelection: !desdeCamara,
      selectionLimit: maximo,
    };
    const r = desdeCamara ? await ImagePicker.launchCameraAsync(opciones) : await ImagePicker.launchImageLibraryAsync(opciones);
    if (r.canceled) return [];
    return r.assets.slice(0, maximo).map((a, i) => {
      if (a.fileSize && a.fileSize > MAX_BYTES) throw new Error("Una de las fotos pesa más de 5 MB.");
      const tipo = a.mimeType ?? "image/jpeg";
      const extension = tipo.includes("png") ? "png" : tipo.includes("webp") ? "webp" : "jpg";
      return { uri: a.uri, nombre: a.fileName ?? `foto-${Date.now()}-${i}.${extension}`, tipo };
    });
  }

  /** Sube las fotos y devuelve sus llaves (lo que guarda el ticket o el mensaje) */
  async subir(fotos: FotoLocal[]): Promise<string[]> {
    const llaves: string[] = [];
    for (const foto of fotos) {
      const formulario = new FormData();
      if (Platform.OS === "web") {
        const blob = await (await fetch(foto.uri)).blob();
        formulario.append("file", blob, foto.nombre);
      } else {
        // En React Native, FormData acepta { uri, name, type }
        formulario.append("file", { uri: foto.uri, name: foto.nombre, type: foto.tipo } as unknown as Blob);
      }
      const r = await this.api.subir<{ key?: string }>("/upload/incidente", formulario);
      if (!r.key) throw new ErrorApi("No se pudo subir la foto.", 500);
      llaves.push(r.key);
    }
    return llaves;
  }

  /** Dirección y cabeceras para mostrar una foto guardada (pasa por la API, no directo a MinIO) */
  fuente(llave: string): { uri: string; headers: Record<string, string> } {
    return {
      uri: `${this.api.urlBase}/upload/incidente?key=${encodeURIComponent(llave)}`,
      headers: this.api.cabeceras(),
    };
  }
}
