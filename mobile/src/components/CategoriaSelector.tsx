import { useEffect, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Wrench, Monitor, Network, ArrowRight } from "lucide-react-native";
import { CATEGORIAS, GRUPOS, GrupoProblema, getGrupoDeCategoria, esGrupo } from "../constants/categorias";

interface CategoriaSelectorProps {
  value: string;                       // Código del tipo elegido ("" si no hay)
  onChange: (codigo: string) => void;  // Se ejecuta al tocar un tipo
  error?: string;                      // Mensaje si no eligió ninguno
  grupoInicial?: string;               // Grupo que llega desde Inicio ("fisico", "infraestructura" o "tecnologico")
}

const ICONOS: Record<GrupoProblema, typeof Wrench> = { fisico: Wrench, infraestructura: Network, tecnologico: Monitor };

// Elegir el tipo de problema en dos pasos, con botones grandes:
// 1. ¿Es un problema con equipos, de infraestructura o con programas?
// 2. ¿Cuál problema exactamente?
// Al final de cada lista hay botones para pasar a los otros grupos, por si no lo encuentra.
export default function CategoriaSelector({ value, onChange, error, grupoInicial }: CategoriaSelectorProps) {
  const inicial =
    getGrupoDeCategoria(value) ??
    (esGrupo(grupoInicial) ? grupoInicial : null);
  const [grupo, setGrupo] = useState<GrupoProblema | null>(inicial);

  // Si el tipo o el grupo llegan después (desde Inicio), se abre ese grupo
  useEffect(() => {
    const g = getGrupoDeCategoria(value);
    if (g) setGrupo(g);
  }, [value]);
  useEffect(() => {
    if (esGrupo(grupoInicial)) setGrupo(grupoInicial);
  }, [grupoInicial]);

  const elegirGrupo = (g: GrupoProblema) => {
    setGrupo(g);
    // Si lo elegido era del otro grupo, se borra para que elija de nuevo
    if (getGrupoDeCategoria(value) !== g) onChange("");
  };

  const otrosGrupos = GRUPOS.filter((g) => g.id !== grupo);
  const tipos = CATEGORIAS.filter((c) => c.grupo === grupo);

  return (
    <View className="mb-[14px] w-full">
      <Text
        className="text-[13px] font-inter text-[#1F2366] mb-1.5 ml-1"
        style={{ fontWeight: "600" }}
      >
        Tipo de problema
      </Text>

      {/* PASO 1: los tres grupos */}
      <Text style={{ fontSize: 14, color: "#4B5563", fontFamily: "Inter_400Regular", marginBottom: 8, marginLeft: 4 }}>
        1. ¿Qué tipo de problema tienes?
      </Text>
      {GRUPOS.map((g) => {
        const elegido = g.id === grupo;
        const Icono = ICONOS[g.id];
        return (
          <TouchableOpacity
            key={g.id}
            onPress={() => elegirGrupo(g.id)}
            activeOpacity={0.7}
            accessibilityRole="radio"
            accessibilityState={{ selected: elegido }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 14,
              marginBottom: 10,
              borderRadius: 12,
              borderWidth: elegido ? 2 : 1,
              borderColor: elegido ? "#201A7A" : "#D1D5DB",
              backgroundColor: elegido ? "#EEEDF8" : "#FFFFFF",
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: elegido ? "#201A7A" : "#EEEDF8",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icono size={22} color={elegido ? "#FFFFFF" : "#201A7A"} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, color: "#201A7A", fontFamily: "Inter_700Bold", fontWeight: "700" }}>
                {g.titulo}
              </Text>
              <Text style={{ fontSize: 13, color: "#6B7280", fontFamily: "Inter_400Regular", marginTop: 2, lineHeight: 18 }}>
                {g.ejemplo}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}

      {/* PASO 2: la lista del grupo elegido */}
      {grupo ? (
        <View style={{ marginTop: 6 }}>
          <Text style={{ fontSize: 14, color: "#4B5563", fontFamily: "Inter_400Regular", marginBottom: 8, marginLeft: 4 }}>
            2. Toca tu problema:
          </Text>

          {tipos.map((categoria) => {
            const elegido = categoria.codigo === value;
            return (
              <TouchableOpacity
                key={categoria.codigo}
                onPress={() => onChange(categoria.codigo)}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ selected: elegido }}
                style={{
                  minHeight: 48,
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  marginBottom: 8,
                  borderRadius: 10,
                  borderWidth: elegido ? 2 : 1,
                  borderColor: elegido ? "#201A7A" : "#D1D5DB",
                  backgroundColor: elegido ? "#EEEDF8" : "#FFFFFF",
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                {/* Círculo que se rellena cuando el tipo está elegido */}
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 2,
                    borderColor: elegido ? "#201A7A" : "#9CA3AF",
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 12,
                  }}
                >
                  {elegido ? (
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: "#201A7A" }} />
                  ) : null}
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 15,
                      color: elegido ? "#201A7A" : "#1F2937",
                      fontFamily: elegido ? "Inter_700Bold" : "Inter_400Regular",
                    }}
                  >
                    {categoria.label}
                  </Text>

                  {/* Tiempo estimado (solo los problemas con programas o internet lo tienen) */}
                  {categoria.tiempo ? (
                    <Text
                      style={{
                        fontSize: 13,
                        color: elegido ? "#201A7A" : "#6B7280",
                        fontFamily: "Inter_400Regular",
                        marginTop: 2,
                      }}
                    >
                      Respuesta estimada: {categoria.tiempo}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}

          {/* Botones para pasar a los otros grupos si no encuentra su problema */}
          {otrosGrupos.map((otroGrupo) => (
            <TouchableOpacity
              key={otroGrupo.id}
              onPress={() => elegirGrupo(otroGrupo.id)}
              activeOpacity={0.7}
              accessibilityRole="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 14,
                marginTop: 4,
                borderRadius: 10,
                borderWidth: 1.5,
                borderStyle: "dashed",
                borderColor: "#A5A1D6",
                backgroundColor: "#FAFAFE",
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, color: "#1F2937", fontFamily: "Inter_400Regular" }}>
                  ¿No está tu problema?
                </Text>
                <Text style={{ fontSize: 15, color: "#201A7A", fontFamily: "Inter_700Bold", fontWeight: "700", marginTop: 2 }}>
                  Míralo en {otroGrupo.titulo}
                </Text>
              </View>
              <ArrowRight size={20} color="#201A7A" strokeWidth={2.5} />
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {error ? (
        <Text className="text-red-500 text-xs mt-1 ml-1 font-inter">{error}</Text>
      ) : null}
    </View>
  );
}