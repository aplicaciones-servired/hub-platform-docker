import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Guarda datos de la sesión: en el celular, cifrados con SecureStore;
 * en el navegador (solo para pruebas con `expo start --web`), en localStorage.
 */
export class AlmacenSeguro {
  private static readonly enWeb = Platform.OS === "web";

  static async guardar(clave: string, valor: string): Promise<void> {
    if (this.enWeb) {
      try {
        localStorage.setItem(clave, valor);
      } catch {
        /* navegador sin almacenamiento: la sesión solo dura mientras la pestaña esté abierta */
      }
      return;
    }
    await SecureStore.setItemAsync(clave, valor);
  }

  static async leer(clave: string): Promise<string | null> {
    if (this.enWeb) {
      try {
        return localStorage.getItem(clave);
      } catch {
        return null;
      }
    }
    return SecureStore.getItemAsync(clave);
  }

  static async borrar(clave: string): Promise<void> {
    if (this.enWeb) {
      try {
        localStorage.removeItem(clave);
      } catch {
        /* nada que borrar */
      }
      return;
    }
    await SecureStore.deleteItemAsync(clave);
  }
}
