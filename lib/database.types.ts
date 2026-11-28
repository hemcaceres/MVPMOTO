
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "comercios": {
                  Row: {
                    "actualizado_en": string,"condicion_iva": string,"creado_en": string,"cuit": string,"direccion": string,"nombre_comercio": string,"origen_punto": unknown,"perfil_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"condicion_iva": string,"creado_en"?: string,"cuit": string,"direccion": string,"nombre_comercio": string,"origen_punto"?: unknown,"perfil_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"condicion_iva"?: string,"creado_en"?: string,"cuit"?: string,"direccion"?: string,"nombre_comercio"?: string,"origen_punto"?: unknown,"perfil_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comercios_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: true
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"config": {
                  Row: {
                    "actualizado_en": string,"cargo_cancelacion_centavos": number,"expiracion_buscando_minutos": number,"expiracion_pendiente_pago_minutos": number,"franjas_criticas": NonNullable<Json>,"id": number,"max_intentos_pin": number,"porcentaje_comision": number,"precio_minimo_centavos": number,"radio_inicial_m": number,"radio_paso_m": number,"radio_paso_minutos": number,"recargo_franja_centavos": number,"suspension_duracion_horas": number,"suspension_umbral_cancelaciones": number,"suspension_ventana_dias": number,"tarifa_por_km_centavos": number,"zona_servicio": unknown
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cargo_cancelacion_centavos": number,"expiracion_buscando_minutos": number,"expiracion_pendiente_pago_minutos": number,"franjas_criticas"?: NonNullable<Json>,"id"?: number,"max_intentos_pin": number,"porcentaje_comision": number,"precio_minimo_centavos": number,"radio_inicial_m": number,"radio_paso_m": number,"radio_paso_minutos": number,"recargo_franja_centavos": number,"suspension_duracion_horas": number,"suspension_umbral_cancelaciones": number,"suspension_ventana_dias": number,"tarifa_por_km_centavos": number,"zona_servicio": unknown
                  }
                  Update: {
                    "actualizado_en"?: string,"cargo_cancelacion_centavos"?: number,"expiracion_buscando_minutos"?: number,"expiracion_pendiente_pago_minutos"?: number,"franjas_criticas"?: NonNullable<Json>,"id"?: number,"max_intentos_pin"?: number,"porcentaje_comision"?: number,"precio_minimo_centavos"?: number,"radio_inicial_m"?: number,"radio_paso_m"?: number,"radio_paso_minutos"?: number,"recargo_franja_centavos"?: number,"suspension_duracion_horas"?: number,"suspension_umbral_cancelaciones"?: number,"suspension_ventana_dias"?: number,"tarifa_por_km_centavos"?: number,"zona_servicio"?: unknown
                  }
                  Relationships: [
                    
                  ]
                },"motociclistas": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"datos_privados_completos": boolean,"disponible": boolean,"perfil_id": string,"suspendido_admin": boolean,"suspendido_hasta": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"datos_privados_completos"?: boolean,"disponible"?: boolean,"perfil_id": string,"suspendido_admin"?: boolean,"suspendido_hasta"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"datos_privados_completos"?: boolean,"disponible"?: boolean,"perfil_id"?: string,"suspendido_admin"?: boolean,"suspendido_hasta"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "motociclistas_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: true
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"motociclistas_privado": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"cvu_cbu": string,"dni_foto_path": string,"dni_numero": string,"perfil_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"cvu_cbu": string,"dni_foto_path": string,"dni_numero": string,"perfil_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"cvu_cbu"?: string,"dni_foto_path"?: string,"dni_numero"?: string,"perfil_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "motociclistas_privado_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: true
      referencedRelation: "motociclistas"
      referencedColumns: ["perfil_id"]
    }
                  ]
                },"perfiles": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"id": string,"nombre": string,"rol": Database["public"]['Enums']["rol_usuario"],"telefono": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"id": string,"nombre": string,"rol": Database["public"]['Enums']["rol_usuario"],"telefono"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"id"?: string,"nombre"?: string,"rol"?: Database["public"]['Enums']["rol_usuario"],"telefono"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"ubicaciones": {
                  Row: {
                    "actualizado_en": string,"motociclista_id": string,"punto": unknown,"rumbo": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"motociclista_id": string,"punto": unknown,"rumbo"?: number | null
                  }
                  Update: {
                    "actualizado_en"?: string,"motociclista_id"?: string,"punto"?: unknown,"rumbo"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ubicaciones_motociclista_id_fkey"
      columns: ["motociclista_id"]
isOneToOne: true
      referencedRelation: "motociclistas"
      referencedColumns: ["perfil_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "es_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"registrar_comercio":
{ Args: { "p_condicion_iva": string,"p_cuit": string,"p_direccion": string,"p_nombre": string,"p_nombre_comercio": string,"p_telefono": string }; Returns: Json
                           },
"registrar_motociclista":
{ Args: { "p_cvu_cbu": string,"p_dni_foto_path": string,"p_dni_numero": string,"p_nombre": string,"p_telefono": string }; Returns: Json
                           },
"registrar_particular":
{ Args: { "p_nombre": string,"p_telefono": string }; Returns: Json
                           }
          }
          Enums: {
            "estado_envio": "pendiente_pago"|"buscando"|"aceptado"|"retirado"|"entregado"|"no_entregado"|"cancelado","rol_usuario": "comercio"|"particular"|"motociclista"|"admin"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "estado_envio": ["pendiente_pago", "buscando", "aceptado", "retirado", "entregado", "no_entregado", "cancelado"],"rol_usuario": ["comercio", "particular", "motociclista", "admin"]
          }
        }
} as const
