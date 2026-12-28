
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
            "admin_auditoria": {
                  Row: {
                    "accion": string,"admin_id": string,"creado_en": string,"detalle": NonNullable<Json>,"entidad": string,"entidad_id": string | null,"id": string,"motivo": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accion": string,"admin_id": string,"creado_en"?: string,"detalle"?: NonNullable<Json>,"entidad": string,"entidad_id"?: string | null,"id"?: string,"motivo"?: string | null
                  }
                  Update: {
                    "accion"?: string,"admin_id"?: string,"creado_en"?: string,"detalle"?: NonNullable<Json>,"entidad"?: string,"entidad_id"?: string | null,"id"?: string,"motivo"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_auditoria_admin_id_fkey"
      columns: ["admin_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ciudades": {
                  Row: {
                    "activa": boolean,"actualizado_en": string,"cargo_cancelacion_centavos": number,"centro_lat": number,"centro_lng": number,"codigo": string,"creado_en": string,"franjas_criticas": NonNullable<Json>,"id": string,"nombre": string,"porcentaje_comision": number,"precio_minimo_centavos": number,"provincia": string,"recargo_franja_centavos": number,"tarifa_por_km_centavos": number,"zona_servicio": unknown,"zoom": number,"_ciudad_json": Json | null
                  }
                  ComputedFields: "_ciudad_json"
                  Insert: {
                    "activa"?: boolean,"actualizado_en"?: string,"cargo_cancelacion_centavos": number,"centro_lat": number,"centro_lng": number,"codigo": string,"creado_en"?: string,"franjas_criticas"?: NonNullable<Json>,"id"?: string,"nombre": string,"porcentaje_comision": number,"precio_minimo_centavos": number,"provincia": string,"recargo_franja_centavos": number,"tarifa_por_km_centavos": number,"zona_servicio": unknown,"zoom"?: number
                  }
                  Update: {
                    "activa"?: boolean,"actualizado_en"?: string,"cargo_cancelacion_centavos"?: number,"centro_lat"?: number,"centro_lng"?: number,"codigo"?: string,"creado_en"?: string,"franjas_criticas"?: NonNullable<Json>,"id"?: string,"nombre"?: string,"porcentaje_comision"?: number,"precio_minimo_centavos"?: number,"provincia"?: string,"recargo_franja_centavos"?: number,"tarifa_por_km_centavos"?: number,"zona_servicio"?: unknown,"zoom"?: number
                  }
                  Relationships: [
                    
                  ]
                },"comercios": {
                  Row: {
                    "actualizado_en": string,"cc_alerta_100_enviada": boolean,"cc_alerta_80_enviada": boolean,"condicion_iva": string,"creado_en": string,"cuenta_corriente_actualizada_en": string | null,"cuenta_corriente_estado": string,"cuenta_corriente_motivo": string | null,"cuit": string,"direccion": string,"nombre_comercio": string,"origen_coords_actualizadas_at": string | null,"origen_place_id": string | null,"origen_punto": unknown,"perfil_id": string,"tope_cuenta_corriente_centavos": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cc_alerta_100_enviada"?: boolean,"cc_alerta_80_enviada"?: boolean,"condicion_iva": string,"creado_en"?: string,"cuenta_corriente_actualizada_en"?: string | null,"cuenta_corriente_estado"?: string,"cuenta_corriente_motivo"?: string | null,"cuit": string,"direccion": string,"nombre_comercio": string,"origen_coords_actualizadas_at"?: string | null,"origen_place_id"?: string | null,"origen_punto"?: unknown,"perfil_id": string,"tope_cuenta_corriente_centavos"?: number | null
                  }
                  Update: {
                    "actualizado_en"?: string,"cc_alerta_100_enviada"?: boolean,"cc_alerta_80_enviada"?: boolean,"condicion_iva"?: string,"creado_en"?: string,"cuenta_corriente_actualizada_en"?: string | null,"cuenta_corriente_estado"?: string,"cuenta_corriente_motivo"?: string | null,"cuit"?: string,"direccion"?: string,"nombre_comercio"?: string,"origen_coords_actualizadas_at"?: string | null,"origen_place_id"?: string | null,"origen_punto"?: unknown,"perfil_id"?: string,"tope_cuenta_corriente_centavos"?: number | null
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
                    "actualizado_en": string,"cargo_cancelacion_centavos": number,"cc_dia_vencimiento": number,"cc_tope_general_centavos": number,"cc_umbral_aviso_pct": number,"costo_mp_porcentaje": number,"expiracion_buscando_minutos": number,"expiracion_pendiente_pago_minutos": number,"franjas_criticas": NonNullable<Json>,"id": number,"max_intentos_pin": number,"porcentaje_comision": number,"precio_minimo_centavos": number,"radio_inicial_m": number,"radio_paso_m": number,"radio_paso_minutos": number,"recargo_franja_centavos": number,"respaldo_al_limite_gratis": boolean,"suspension_duracion_horas": number,"suspension_umbral_cancelaciones": number,"suspension_ventana_dias": number,"tarifa_por_km_centavos": number,"ubicacion_frescura_seg": number,"usar_google_maps": boolean,"zona_servicio": unknown
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cargo_cancelacion_centavos": number,"cc_dia_vencimiento"?: number,"cc_tope_general_centavos"?: number,"cc_umbral_aviso_pct"?: number,"costo_mp_porcentaje"?: number,"expiracion_buscando_minutos": number,"expiracion_pendiente_pago_minutos": number,"franjas_criticas"?: NonNullable<Json>,"id"?: number,"max_intentos_pin": number,"porcentaje_comision": number,"precio_minimo_centavos": number,"radio_inicial_m": number,"radio_paso_m": number,"radio_paso_minutos": number,"recargo_franja_centavos": number,"respaldo_al_limite_gratis"?: boolean,"suspension_duracion_horas": number,"suspension_umbral_cancelaciones": number,"suspension_ventana_dias": number,"tarifa_por_km_centavos": number,"ubicacion_frescura_seg"?: number,"usar_google_maps"?: boolean,"zona_servicio": unknown
                  }
                  Update: {
                    "actualizado_en"?: string,"cargo_cancelacion_centavos"?: number,"cc_dia_vencimiento"?: number,"cc_tope_general_centavos"?: number,"cc_umbral_aviso_pct"?: number,"costo_mp_porcentaje"?: number,"expiracion_buscando_minutos"?: number,"expiracion_pendiente_pago_minutos"?: number,"franjas_criticas"?: NonNullable<Json>,"id"?: number,"max_intentos_pin"?: number,"porcentaje_comision"?: number,"precio_minimo_centavos"?: number,"radio_inicial_m"?: number,"radio_paso_m"?: number,"radio_paso_minutos"?: number,"recargo_franja_centavos"?: number,"respaldo_al_limite_gratis"?: boolean,"suspension_duracion_horas"?: number,"suspension_umbral_cancelaciones"?: number,"suspension_ventana_dias"?: number,"tarifa_por_km_centavos"?: number,"ubicacion_frescura_seg"?: number,"usar_google_maps"?: boolean,"zona_servicio"?: unknown
                  }
                  Relationships: [
                    
                  ]
                },"cotizaciones": {
                  Row: {
                    "cargo_cancelacion_centavos": number,"ciudad_id": string,"cliente_id": string,"comision_centavos": number,"consumida_en": string | null,"creado_en": string,"destino_direccion": string,"destino_place_id": string | null,"destino_punto": unknown,"distancia_m": number,"duracion_seg": number,"en_franja_critica": boolean,"expira_en": string,"ganancia_motociclista_centavos": number,"id": string,"origen_direccion": string,"origen_place_id": string | null,"origen_punto": unknown,"precio_base_centavos": number,"precio_centavos": number,"recargo_centavos": number,"ruta_geojson": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cargo_cancelacion_centavos": number,"ciudad_id": string,"cliente_id": string,"comision_centavos": number,"consumida_en"?: string | null,"creado_en"?: string,"destino_direccion": string,"destino_place_id"?: string | null,"destino_punto"?: unknown,"distancia_m": number,"duracion_seg": number,"en_franja_critica"?: boolean,"expira_en"?: string,"ganancia_motociclista_centavos": number,"id"?: string,"origen_direccion": string,"origen_place_id"?: string | null,"origen_punto"?: unknown,"precio_base_centavos": number,"precio_centavos": number,"recargo_centavos": number,"ruta_geojson"?: Json | null
                  }
                  Update: {
                    "cargo_cancelacion_centavos"?: number,"ciudad_id"?: string,"cliente_id"?: string,"comision_centavos"?: number,"consumida_en"?: string | null,"creado_en"?: string,"destino_direccion"?: string,"destino_place_id"?: string | null,"destino_punto"?: unknown,"distancia_m"?: number,"duracion_seg"?: number,"en_franja_critica"?: boolean,"expira_en"?: string,"ganancia_motociclista_centavos"?: number,"id"?: string,"origen_direccion"?: string,"origen_place_id"?: string | null,"origen_punto"?: unknown,"precio_base_centavos"?: number,"precio_centavos"?: number,"recargo_centavos"?: number,"ruta_geojson"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cotizaciones_ciudad_id_fkey"
      columns: ["ciudad_id"]
isOneToOne: false
      referencedRelation: "ciudades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cotizaciones_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"envio_eventos": {
                  Row: {
                    "actor_id": string | null,"actor_rol": Database["public"]['Enums']["rol_usuario"] | null,"creado_en": string,"envio_id": string,"estado_anterior": Database["public"]['Enums']["estado_envio"] | null,"estado_nuevo": Database["public"]['Enums']["estado_envio"],"id": string,"motivo": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_rol"?: Database["public"]['Enums']["rol_usuario"] | null,"creado_en"?: string,"envio_id": string,"estado_anterior"?: Database["public"]['Enums']["estado_envio"] | null,"estado_nuevo": Database["public"]['Enums']["estado_envio"],"id"?: string,"motivo"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_rol"?: Database["public"]['Enums']["rol_usuario"] | null,"creado_en"?: string,"envio_id"?: string,"estado_anterior"?: Database["public"]['Enums']["estado_envio"] | null,"estado_nuevo"?: Database["public"]['Enums']["estado_envio"],"id"?: string,"motivo"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "envio_eventos_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "envio_eventos_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: false
      referencedRelation: "envios"
      referencedColumns: ["id"]
    }
                  ]
                },"envio_pines": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"envio_id": string,"intentos_fallidos": number,"pin_hash": string,"pin_visible": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"envio_id": string,"intentos_fallidos"?: number,"pin_hash": string,"pin_visible": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"envio_id"?: string,"intentos_fallidos"?: number,"pin_hash"?: string,"pin_visible"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "envio_pines_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: true
      referencedRelation: "envios"
      referencedColumns: ["id"]
    }
                  ]
                },"envios": {
                  Row: {
                    "aceptado_en": string | null,"actualizado_en": string,"buscando_desde": string | null,"cargo_cancelacion_centavos": number,"ciudad_id": string,"cliente_id": string,"comision_centavos": number,"creado_en": string,"descripcion_paquete": string,"destinatario_nombre": string,"destinatario_telefono": string,"destino_direccion": string,"destino_place_id": string | null,"destino_punto": unknown,"distancia_m": number,"duracion_seg": number,"en_franja_critica": boolean,"estado": Database["public"]['Enums']["estado_envio"],"finalizado_en": string | null,"ganancia_motociclista_centavos": number,"id": string,"modalidad_pago": string,"motociclista_id": string | null,"mp_order_id": string | null,"mp_preference_id": string | null,"origen_direccion": string,"origen_place_id": string | null,"origen_punto": unknown,"precio_base_centavos": number,"precio_centavos": number,"recargo_centavos": number,"retirado_en": string | null,"ruta_geojson": Json | null,"tipo_cliente": Database["public"]['Enums']["rol_usuario"]
                  }
                  ComputedFields: never
                  Insert: {
                    "aceptado_en"?: string | null,"actualizado_en"?: string,"buscando_desde"?: string | null,"cargo_cancelacion_centavos": number,"ciudad_id": string,"cliente_id": string,"comision_centavos": number,"creado_en"?: string,"descripcion_paquete": string,"destinatario_nombre": string,"destinatario_telefono": string,"destino_direccion": string,"destino_place_id"?: string | null,"destino_punto"?: unknown,"distancia_m": number,"duracion_seg": number,"en_franja_critica"?: boolean,"estado": Database["public"]['Enums']["estado_envio"],"finalizado_en"?: string | null,"ganancia_motociclista_centavos": number,"id"?: string,"modalidad_pago"?: string,"motociclista_id"?: string | null,"mp_order_id"?: string | null,"mp_preference_id"?: string | null,"origen_direccion": string,"origen_place_id"?: string | null,"origen_punto"?: unknown,"precio_base_centavos": number,"precio_centavos": number,"recargo_centavos": number,"retirado_en"?: string | null,"ruta_geojson"?: Json | null,"tipo_cliente": Database["public"]['Enums']["rol_usuario"]
                  }
                  Update: {
                    "aceptado_en"?: string | null,"actualizado_en"?: string,"buscando_desde"?: string | null,"cargo_cancelacion_centavos"?: number,"ciudad_id"?: string,"cliente_id"?: string,"comision_centavos"?: number,"creado_en"?: string,"descripcion_paquete"?: string,"destinatario_nombre"?: string,"destinatario_telefono"?: string,"destino_direccion"?: string,"destino_place_id"?: string | null,"destino_punto"?: unknown,"distancia_m"?: number,"duracion_seg"?: number,"en_franja_critica"?: boolean,"estado"?: Database["public"]['Enums']["estado_envio"],"finalizado_en"?: string | null,"ganancia_motociclista_centavos"?: number,"id"?: string,"modalidad_pago"?: string,"motociclista_id"?: string | null,"mp_order_id"?: string | null,"mp_preference_id"?: string | null,"origen_direccion"?: string,"origen_place_id"?: string | null,"origen_punto"?: unknown,"precio_base_centavos"?: number,"precio_centavos"?: number,"recargo_centavos"?: number,"retirado_en"?: string | null,"ruta_geojson"?: Json | null,"tipo_cliente"?: Database["public"]['Enums']["rol_usuario"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "envios_ciudad_id_fkey"
      columns: ["ciudad_id"]
isOneToOne: false
      referencedRelation: "ciudades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "envios_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "envios_motociclista_id_fkey"
      columns: ["motociclista_id"]
isOneToOne: false
      referencedRelation: "motociclistas"
      referencedColumns: ["perfil_id"]
    }
                  ]
                },"google_maps_uso_mensual": {
                  Row: {
                    "actualizado_en": string,"aviso_enviado_at": string | null,"creado_en": string,"mes": string,"servicio": string,"umbral": number,"usos": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"aviso_enviado_at"?: string | null,"creado_en"?: string,"mes": string,"servicio": string,"umbral"?: number,"usos"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"aviso_enviado_at"?: string | null,"creado_en"?: string,"mes"?: string,"servicio"?: string,"umbral"?: number,"usos"?: number
                  }
                  Relationships: [
                    
                  ]
                },"liquidaciones": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"facturado_en": string | null,"id": string,"imputado_en_movimientos": boolean,"monto_centavos": number,"nota": string | null,"pagado_en": string | null,"perfil_id": string,"periodo": unknown,"referencia": string | null,"tipo": string,"transferido_en": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"facturado_en"?: string | null,"id"?: string,"imputado_en_movimientos"?: boolean,"monto_centavos": number,"nota"?: string | null,"pagado_en"?: string | null,"perfil_id": string,"periodo": unknown,"referencia"?: string | null,"tipo": string,"transferido_en"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"facturado_en"?: string | null,"id"?: string,"imputado_en_movimientos"?: boolean,"monto_centavos"?: number,"nota"?: string | null,"pagado_en"?: string | null,"perfil_id"?: string,"periodo"?: unknown,"referencia"?: string | null,"tipo"?: string,"transferido_en"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "liquidaciones_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"motociclistas": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"datos_privados_completos": boolean,"disponible": boolean,"perfil_id": string,"suspendido_admin": boolean,"suspendido_hasta": string | null,"ultima_suspension_fin": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"datos_privados_completos"?: boolean,"disponible"?: boolean,"perfil_id": string,"suspendido_admin"?: boolean,"suspendido_hasta"?: string | null,"ultima_suspension_fin"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"datos_privados_completos"?: boolean,"disponible"?: boolean,"perfil_id"?: string,"suspendido_admin"?: boolean,"suspendido_hasta"?: string | null,"ultima_suspension_fin"?: string | null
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
                },"motociclistas_datos_cobro_historial": {
                  Row: {
                    "cambios": NonNullable<Json>,"creado_en": string,"id": string,"perfil_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cambios": NonNullable<Json>,"creado_en"?: string,"id"?: string,"perfil_id": string
                  }
                  Update: {
                    "cambios"?: NonNullable<Json>,"creado_en"?: string,"id"?: string,"perfil_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "motociclistas_datos_cobro_historial_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: false
      referencedRelation: "motociclistas"
      referencedColumns: ["perfil_id"]
    }
                  ]
                },"motociclistas_privado": {
                  Row: {
                    "actualizado_en": string,"alias": string | null,"creado_en": string,"cuil_cuit": string | null,"cvu_cbu": string | null,"dni_foto_path": string,"dni_numero": string,"perfil_id": string,"titular_nombre": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"alias"?: string | null,"creado_en"?: string,"cuil_cuit"?: string | null,"cvu_cbu"?: string | null,"dni_foto_path": string,"dni_numero": string,"perfil_id": string,"titular_nombre"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"alias"?: string | null,"creado_en"?: string,"cuil_cuit"?: string | null,"cvu_cbu"?: string | null,"dni_foto_path"?: string,"dni_numero"?: string,"perfil_id"?: string,"titular_nombre"?: string | null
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
                },"movimientos": {
                  Row: {
                    "creado_en": string,"envio_id": string | null,"id": string,"monto_centavos": number,"nota": string | null,"pago_cuenta_corriente_id": string | null,"perfil_id": string | null,"sentido": string,"tipo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"envio_id"?: string | null,"id"?: string,"monto_centavos": number,"nota"?: string | null,"pago_cuenta_corriente_id"?: string | null,"perfil_id"?: string | null,"sentido": string,"tipo": string
                  }
                  Update: {
                    "creado_en"?: string,"envio_id"?: string | null,"id"?: string,"monto_centavos"?: number,"nota"?: string | null,"pago_cuenta_corriente_id"?: string | null,"perfil_id"?: string | null,"sentido"?: string,"tipo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "movimientos_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: false
      referencedRelation: "envios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movimientos_pago_cuenta_corriente_id_fkey"
      columns: ["pago_cuenta_corriente_id"]
isOneToOne: false
      referencedRelation: "pagos_cuenta_corriente"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movimientos_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ofertas": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"distancia_al_origen_m": number,"envio_id": string,"estado": string,"id": string,"motociclista_id": string,"radio_aplicado_m": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"distancia_al_origen_m": number,"envio_id": string,"estado"?: string,"id"?: string,"motociclista_id": string,"radio_aplicado_m": number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"distancia_al_origen_m"?: number,"envio_id"?: string,"estado"?: string,"id"?: string,"motociclista_id"?: string,"radio_aplicado_m"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ofertas_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: false
      referencedRelation: "envios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ofertas_motociclista_id_fkey"
      columns: ["motociclista_id"]
isOneToOne: false
      referencedRelation: "motociclistas"
      referencedColumns: ["perfil_id"]
    }
                  ]
                },"pagos": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"envio_id": string,"es_duplicado": boolean,"es_monto_divergente": boolean,"es_tardio": boolean,"estado": string,"estado_detalle": string | null,"id": string,"moneda": string,"monto_centavos": number,"mp_order_id": string | null,"mp_payment_id": string,"mp_preference_id": string | null,"payload_resumen": Json | null,"contracargo_en": string | null,"devuelto_externo_en": string | null,"monto_devuelto_externo_centavos": number,"revisado_mp_en": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"envio_id": string,"es_duplicado"?: boolean,"es_monto_divergente"?: boolean,"es_tardio"?: boolean,"estado": string,"estado_detalle"?: string | null,"id"?: string,"moneda"?: string,"monto_centavos": number,"mp_order_id"?: string | null,"mp_payment_id": string,"mp_preference_id"?: string | null,"payload_resumen"?: Json | null,"contracargo_en"?: string | null,"devuelto_externo_en"?: string | null,"monto_devuelto_externo_centavos"?: number,"revisado_mp_en"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"envio_id"?: string,"es_duplicado"?: boolean,"es_monto_divergente"?: boolean,"es_tardio"?: boolean,"estado"?: string,"estado_detalle"?: string | null,"id"?: string,"moneda"?: string,"monto_centavos"?: number,"mp_order_id"?: string | null,"mp_payment_id"?: string,"mp_preference_id"?: string | null,"payload_resumen"?: Json | null,"contracargo_en"?: string | null,"devuelto_externo_en"?: string | null,"monto_devuelto_externo_centavos"?: number,"revisado_mp_en"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pagos_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: false
      referencedRelation: "envios"
      referencedColumns: ["id"]
    }
                  ]
                },"pagos_cuenta_corriente": {
                  Row: {
                    "acreditado_en": string | null,"actualizado_en": string,"contracargo_en": string | null,"creado_en": string,"devuelto_en": string | null,"estado": string,"estado_detalle": string | null,"id": string,"moneda": string,"monto_centavos": number,"monto_devuelto_centavos": number,"mp_order_id": string | null,"mp_payment_id": string | null,"payload_resumen": Json | null,"perfil_id": string,"revisado_mp_en": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acreditado_en"?: string | null,"actualizado_en"?: string,"contracargo_en"?: string | null,"creado_en"?: string,"devuelto_en"?: string | null,"estado"?: string,"estado_detalle"?: string | null,"id"?: string,"moneda"?: string,"monto_centavos": number,"monto_devuelto_centavos"?: number,"mp_order_id"?: string | null,"mp_payment_id"?: string | null,"payload_resumen"?: Json | null,"perfil_id": string,"revisado_mp_en"?: string | null
                  }
                  Update: {
                    "acreditado_en"?: string | null,"actualizado_en"?: string,"contracargo_en"?: string | null,"creado_en"?: string,"devuelto_en"?: string | null,"estado"?: string,"estado_detalle"?: string | null,"id"?: string,"moneda"?: string,"monto_centavos"?: number,"monto_devuelto_centavos"?: number,"mp_order_id"?: string | null,"mp_payment_id"?: string | null,"payload_resumen"?: Json | null,"perfil_id"?: string,"revisado_mp_en"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pagos_cuenta_corriente_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: false
      referencedRelation: "comercios"
      referencedColumns: ["perfil_id"]
    }
                  ]
                },"pagos_motociclista": {
                  Row: {
                    "anulado_en": string | null,"anulado_por": string | null,"aviso_cambio_datos_en": string | null,"creado_en": string,"creado_por": string,"destino_alias": string | null,"destino_cuil_cuit": string | null,"destino_cvu_cbu": string | null,"destino_tipo": string,"destino_titular": string,"estado": string,"hasta": string | null,"id": string,"monto_centavos": number,"motivo_anulacion": string | null,"pagado_en": string | null,"pagado_por": string | null,"perfil_id": string,"referencia_operacion": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"aviso_cambio_datos_en"?: string | null,"creado_en"?: string,"creado_por": string,"destino_alias"?: string | null,"destino_cuil_cuit"?: string | null,"destino_cvu_cbu"?: string | null,"destino_tipo": string,"destino_titular": string,"estado"?: string,"hasta"?: string | null,"id"?: string,"monto_centavos": number,"motivo_anulacion"?: string | null,"pagado_en"?: string | null,"pagado_por"?: string | null,"perfil_id": string,"referencia_operacion"?: string | null
                  }
                  Update: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"aviso_cambio_datos_en"?: string | null,"creado_en"?: string,"creado_por"?: string,"destino_alias"?: string | null,"destino_cuil_cuit"?: string | null,"destino_cvu_cbu"?: string | null,"destino_tipo"?: string,"destino_titular"?: string,"estado"?: string,"hasta"?: string | null,"id"?: string,"monto_centavos"?: number,"motivo_anulacion"?: string | null,"pagado_en"?: string | null,"pagado_por"?: string | null,"perfil_id"?: string,"referencia_operacion"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pagos_motociclista_anulado_por_fkey"
      columns: ["anulado_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pagos_motociclista_creado_por_fkey"
      columns: ["creado_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pagos_motociclista_pagado_por_fkey"
      columns: ["pagado_por"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pagos_motociclista_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"pagos_motociclista_movimientos": {
                  Row: {
                    "activo": boolean,"movimiento_id": string,"pago_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"movimiento_id": string,"pago_id": string
                  }
                  Update: {
                    "activo"?: boolean,"movimiento_id"?: string,"pago_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pagos_motociclista_movimientos_movimiento_id_fkey"
      columns: ["movimiento_id"]
isOneToOne: false
      referencedRelation: "movimientos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pagos_motociclista_movimientos_pago_id_fkey"
      columns: ["pago_id"]
isOneToOne: false
      referencedRelation: "pagos_motociclista"
      referencedColumns: ["id"]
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
                },"reembolsos": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"envio_id": string,"error_detalle": string | null,"estado": string,"id": string,"idempotency_key": string,"intentos": number,"monto_centavos": number,"motivo": string,"mp_refund_id": string | null,"pago_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"envio_id": string,"error_detalle"?: string | null,"estado"?: string,"id"?: string,"idempotency_key": string,"intentos"?: number,"monto_centavos": number,"motivo": string,"mp_refund_id"?: string | null,"pago_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"envio_id"?: string,"error_detalle"?: string | null,"estado"?: string,"id"?: string,"idempotency_key"?: string,"intentos"?: number,"monto_centavos"?: number,"motivo"?: string,"mp_refund_id"?: string | null,"pago_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reembolsos_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: false
      referencedRelation: "envios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reembolsos_pago_id_fkey"
      columns: ["pago_id"]
isOneToOne: false
      referencedRelation: "pagos"
      referencedColumns: ["id"]
    }
                  ]
                },"suscripciones_push": {
                  Row: {
                    "activa": boolean,"actualizado_en": string,"auth": string,"creado_en": string,"endpoint": string,"fallos_consecutivos": number,"id": string,"p256dh": string,"perfil_id": string,"ultimo_envio_en": string | null,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activa"?: boolean,"actualizado_en"?: string,"auth": string,"creado_en"?: string,"endpoint": string,"fallos_consecutivos"?: number,"id"?: string,"p256dh": string,"perfil_id": string,"ultimo_envio_en"?: string | null,"user_agent"?: string | null
                  }
                  Update: {
                    "activa"?: boolean,"actualizado_en"?: string,"auth"?: string,"creado_en"?: string,"endpoint"?: string,"fallos_consecutivos"?: number,"id"?: string,"p256dh"?: string,"perfil_id"?: string,"ultimo_envio_en"?: string | null,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "suscripciones_push_perfil_id_fkey"
      columns: ["perfil_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tareas_salientes": {
                  Row: {
                    "actualizado_en": string,"bloqueada_hasta": string | null,"clave_idempotencia": string,"creado_en": string,"destinatario_id": string | null,"disponible_en": string,"envio_id": string | null,"estado": string,"id": string,"intentos": number,"max_intentos": number,"oferta_id": string | null,"payload": NonNullable<Json>,"procesada_en": string | null,"reembolso_id": string | null,"tipo": string,"ultimo_error": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"bloqueada_hasta"?: string | null,"clave_idempotencia": string,"creado_en"?: string,"destinatario_id"?: string | null,"disponible_en"?: string,"envio_id"?: string | null,"estado"?: string,"id"?: string,"intentos"?: number,"max_intentos"?: number,"oferta_id"?: string | null,"payload"?: NonNullable<Json>,"procesada_en"?: string | null,"reembolso_id"?: string | null,"tipo": string,"ultimo_error"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"bloqueada_hasta"?: string | null,"clave_idempotencia"?: string,"creado_en"?: string,"destinatario_id"?: string | null,"disponible_en"?: string,"envio_id"?: string | null,"estado"?: string,"id"?: string,"intentos"?: number,"max_intentos"?: number,"oferta_id"?: string | null,"payload"?: NonNullable<Json>,"procesada_en"?: string | null,"reembolso_id"?: string | null,"tipo"?: string,"ultimo_error"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tareas_salientes_destinatario_id_fkey"
      columns: ["destinatario_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tareas_salientes_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: false
      referencedRelation: "envios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tareas_salientes_oferta_id_fkey"
      columns: ["oferta_id"]
isOneToOne: false
      referencedRelation: "ofertas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tareas_salientes_reembolso_id_fkey"
      columns: ["reembolso_id"]
isOneToOne: false
      referencedRelation: "reembolsos"
      referencedColumns: ["id"]
    }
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
                },"calificaciones": {
                  Row: {
                    "actualizado_en": string,"ciudad_id": string | null,"cliente_id": string,"comentario": string | null,"comentario_oculto": boolean,"comentario_oculto_en": string | null,"comentario_oculto_por": string | null,"creado_en": string,"envio_id": string,"estrellas": number,"id": string,"motivos": string[],"motociclista_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"ciudad_id"?: string | null,"cliente_id": string,"comentario"?: string | null,"comentario_oculto"?: boolean,"comentario_oculto_en"?: string | null,"comentario_oculto_por"?: string | null,"creado_en"?: string,"envio_id": string,"estrellas": number,"id"?: string,"motivos"?: string[],"motociclista_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"ciudad_id"?: string | null,"cliente_id"?: string,"comentario"?: string | null,"comentario_oculto"?: boolean,"comentario_oculto_en"?: string | null,"comentario_oculto_por"?: string | null,"creado_en"?: string,"envio_id"?: string,"estrellas"?: number,"id"?: string,"motivos"?: string[],"motociclista_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calificaciones_ciudad_id_fkey"
      columns: ["ciudad_id"]
isOneToOne: false
      referencedRelation: "ciudades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calificaciones_cliente_id_fkey"
      columns: ["cliente_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calificaciones_envio_id_fkey"
      columns: ["envio_id"]
isOneToOne: true
      referencedRelation: "envios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calificaciones_motociclista_id_fkey"
      columns: ["motociclista_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calificacion_advertencias": {
                  Row: {
                    "cantidad_30d": number,"enviada_en": string,"enviada_por": string | null,"id": string,"mensaje": string,"motivos_principales": string[],"motociclista_id": string,"nivel": string,"promedio_30d": number | null,"resuelta_en": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cantidad_30d"?: number,"enviada_en"?: string,"enviada_por"?: string | null,"id"?: string,"mensaje": string,"motivos_principales"?: string[],"motociclista_id": string,"nivel": string,"promedio_30d"?: number | null,"resuelta_en"?: string | null
                  }
                  Update: {
                    "cantidad_30d"?: number,"enviada_en"?: string,"enviada_por"?: string | null,"id"?: string,"mensaje"?: string,"motivos_principales"?: string[],"motociclista_id"?: string,"nivel"?: string,"promedio_30d"?: number | null,"resuelta_en"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "calificacion_advertencias_motociclista_id_fkey"
      columns: ["motociclista_id"]
isOneToOne: false
      referencedRelation: "perfiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_admin_error":
{ Args: { "p_code": string,"p_message": string }; Returns: Json
                           },
"_calcular_cuenta_corriente_comercio":
{ Args: { "p_ahora"?: string,"p_perfil_id": string }; Returns: Json
                           },
"_ciudad_json":
{ Args: { "p_c": Omit<Database["public"]['Tables']["ciudades"]['Row'], Database["public"]['Tables']["ciudades"]['ComputedFields']> }; Returns: Json
                           },
"_ciudad_por_defecto":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_ciudad_superpuesta":
{ Args: { "p_ciudad_id": string,"p_zona": unknown }; Returns: string
                           },
"_confirmar_envio_interno":
{ Args: { "p_actor_id": string,"p_actor_rol": Database["public"]['Enums']["rol_usuario"],"p_envio_id": string,"p_estado_anterior"?: Database["public"]['Enums']["estado_envio"] }; Returns: string
                           },
"_encolar_tarea_saliente":
{ Args: { "p_clave_idempotencia": string,"p_destinatario_id": string,"p_envio_id": string,"p_max_intentos"?: number,"p_oferta_id": string,"p_payload": Json,"p_reembolso_id": string,"p_tipo": string }; Returns: string
                           },
"_enmascarar_dato_cobro":
{ Args: { "p_valor": string }; Returns: string
                           },
"_evaluar_alertas_tope_comercio":
{ Args: { "p_ahora"?: string,"p_forzar_tope"?: boolean,"p_perfil_id": string }; Returns: Json
                           },
"_mes_calendario_actual":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_registrar_admin_auditoria":
{ Args: { "p_accion": string,"p_admin_id": string,"p_detalle"?: Json,"p_entidad": string,"p_entidad_id"?: string,"p_motivo"?: string }; Returns: undefined
                           },
"_sincronizar_liquidaciones_y_estado_cc":
{ Args: { "p_ahora"?: string,"p_perfil_id": string,"p_referencia"?: string }; Returns: Json
                           },
"_validar_cuil_cuit":
{ Args: { "p_valor": string }; Returns: boolean
                           },
"_validar_cvu_cbu":
{ Args: { "p_valor": string }; Returns: boolean
                           },
"aceptar_envio":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"actualizar_datos_cobro":
{ Args: { "p_alias": string | null,"p_cuil_cuit"?: string,"p_cvu_cbu": string | null,"p_titular_nombre": string }; Returns: Json
                           },
"actualizar_disponibilidad_y_ubicacion":
{ Args: { "p_disponible": boolean,"p_lat"?: number,"p_lng"?: number,"p_rumbo"?: number }; Returns: Json
                           },
"actualizar_origen_comercio":
{ Args: { "p_direccion": string,"p_lat": number,"p_lng": number,"p_place_id"?: string }; Returns: Json
                           },
"admin_actualizar_ciudad":
{ Args: { "p_cargo_cancelacion_centavos": number,"p_centro_lat": number,"p_centro_lng": number,"p_ciudad_id": string,"p_franjas_criticas": Json,"p_nombre": string,"p_porcentaje_comision": number,"p_precio_minimo_centavos": number,"p_provincia": string,"p_recargo_franja_centavos": number,"p_tarifa_por_km_centavos": number,"p_zoom": number }; Returns: Json
                           },
"admin_actualizar_config":
{ Args: { "p_expiracion_buscando_minutos": number,"p_expiracion_pendiente_pago_minutos": number,"p_max_intentos_pin": number,"p_radio_inicial_m": number,"p_radio_paso_m": number,"p_radio_paso_minutos": number,"p_respaldo_al_limite_gratis"?: boolean,"p_suspension_duracion_horas": number,"p_suspension_umbral_cancelaciones": number,"p_suspension_ventana_dias": number,"p_ubicacion_frescura_seg": number,"p_usar_google_maps"?: boolean }; Returns: Json
                           },
"admin_actualizar_config_cuenta_corriente":
{ Args: { "p_dia_vencimiento": number,"p_tope_general_centavos": number,"p_umbral_aviso_pct": number }; Returns: Json
                           },
"admin_actualizar_costo_mp":
{ Args: { "p_porcentaje": number }; Returns: Json
                           },
"admin_actualizar_estado_cuenta_corriente":
{ Args: { "p_estado": string,"p_motivo": string,"p_perfil_id": string }; Returns: Json
                           },
"admin_actualizar_google_maps_config":
{ Args: { "p_respaldo_al_limite_gratis": boolean,"p_usar_google_maps": boolean }; Returns: Json
                           },
"admin_actualizar_liquidacion_comercio":
{ Args: { "p_accion": string,"p_mes_inicio": string,"p_nota"?: string,"p_perfil_id": string,"p_referencia"?: string }; Returns: Json
                           },
"admin_actualizar_suspension_motociclista":
{ Args: { "p_levantar_suspension_temporal"?: boolean,"p_motivo"?: string,"p_perfil_id": string,"p_suspendido_admin": boolean }; Returns: Json
                           },
"admin_actualizar_tope_comercio":
{ Args: { "p_motivo"?: string,"p_perfil_id": string,"p_tope_centavos"?: number }; Returns: Json
                           },
"admin_actualizar_zona_ciudad":
{ Args: { "p_ciudad_id": string,"p_geojson": Json }; Returns: Json
                           },
"admin_anular_pago_motociclista":
{ Args: { "p_motivo": string,"p_pago_id": string }; Returns: Json
                           },
"admin_cambiar_estado_ciudad":
{ Args: { "p_activa": boolean,"p_ciudad_id": string }; Returns: Json
                           },
"admin_cerrar_pago_motociclista":
{ Args: { "p_hasta"?: string,"p_monto_esperado_centavos"?: number,"p_perfil_id": string }; Returns: Json
                           },
"admin_confirmar_pago_motociclista":
{ Args: { "p_pago_id": string,"p_referencia": string }; Returns: Json
                           },
"admin_crear_ajuste_movimiento":
{ Args: { "p_envio_id"?: string,"p_monto_centavos": number,"p_nota": string,"p_perfil_id": string,"p_sentido": string }; Returns: Json
                           },
"admin_crear_ciudad":
{ Args: { "p_centro_lat": number,"p_centro_lng": number,"p_codigo": string,"p_copiar_tarifas_de": string,"p_nombre": string,"p_provincia": string }; Returns: Json
                           },
"admin_detalle_saldo_motociclista":
{ Args: { "p_hasta"?: string,"p_perfil_id": string }; Returns: Json
                           },
"admin_exportar_pagos_motociclistas":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"admin_listar_ciudades":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_listar_cuentas_ajuste":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_listar_cuentas_corrientes_comercios":
{ Args: { "p_estado"?: string,"p_mes_inicio"?: string }; Returns: Json
                           },
"admin_listar_envios":
{ Args: { "p_busqueda"?: string,"p_ciudad_id"?: string,"p_estado"?: Database["public"]['Enums']["estado_envio"],"p_limite"?: number,"p_offset"?: number,"p_solo_incidencias"?: boolean }; Returns: Json
                           },
"admin_listar_estado_cuentas_comercios":
{ Args: { "p_filtro"?: string }; Returns: Json
                           },
"admin_listar_liquidaciones_motociclistas":
{ Args: { "p_periodo_desde"?: string,"p_periodo_hasta"?: string,"p_solo_pendientes"?: boolean }; Returns: Json
                           },
"admin_listar_motociclistas":
{ Args: { "p_busqueda"?: string,"p_filtro"?: string,"p_limite"?: number,"p_offset"?: number }; Returns: Json
                           },
"admin_listar_movimientos":
{ Args: { "p_limite"?: number,"p_offset"?: number,"p_perfil_id"?: string,"p_tipo"?: string }; Returns: Json
                           },
"admin_listar_reembolsos":
{ Args: { "p_estado"?: string,"p_limite"?: number,"p_offset"?: number }; Returns: Json
                           },
"admin_marcar_liquidacion_motociclista_transferida":
{ Args: { "p_nota"?: string,"p_perfil_id": string,"p_periodo_desde": string,"p_periodo_hasta": string,"p_referencia"?: string }; Returns: Json
                           },
"admin_obtener_config":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_obtener_detalle_envio":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"admin_obtener_motociclista_detalle":
{ Args: { "p_perfil_id": string }; Returns: Json
                           },
"admin_obtener_resumen_operativo":
{ Args: { "p_ciudad_id"?: string }; Returns: Json
                           },
"admin_obtener_uso_google_maps":
{ Args: { "p_mes"?: string }; Returns: Json
                           },
"admin_punto_en_ciudad":
{ Args: { "p_ciudad_id": string,"p_lat": number,"p_lng": number }; Returns: Json
                           },
"admin_registrar_lectura_dni":
{ Args: { "p_perfil_id": string }; Returns: Json
                           },
"admin_reintentar_reembolso":
{ Args: { "p_motivo"?: string,"p_reembolso_id": string }; Returns: Json
                           },
"admin_saldos_motociclistas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"calcular_precio":
{ Args: { "p_distancia_m": number,"p_momento"?: string }; Returns: Json
                           },
"calcular_precio_ciudad":
{ Args: { "p_ciudad_id": string,"p_distancia_m": number,"p_momento": string }; Returns: Json
                           },
"cancelar_envio_cliente":
{ Args: { "p_aceptar_cargo"?: boolean,"p_envio_id": string,"p_motivo"?: string }; Returns: Json
                           },
"cancelar_envio_motociclista":
{ Args: { "p_envio_id": string,"p_motivo"?: string }; Returns: Json
                           },
"ciudad_activa_de_punto":
{ Args: { "p_punto": unknown }; Returns: {
              "activa": boolean,
"actualizado_en": string,
"cargo_cancelacion_centavos": number,
"centro_lat": number,
"centro_lng": number,
"codigo": string,
"creado_en": string,
"franjas_criticas": NonNullable<Json>,
"id": string,
"nombre": string,
"porcentaje_comision": number,
"precio_minimo_centavos": number,
"provincia": string,
"recargo_franja_centavos": number,
"tarifa_por_km_centavos": number,
"zona_servicio": unknown,
"zoom": number
            }
                          SetofOptions: {
        from: "*"
        to: "ciudades"
        isOneToOne: true
        isSetofReturn: false
      } },
"completar_tarea_saliente":
{ Args: { "p_tarea_id": string }; Returns: boolean
                           },
"configurar_despacho_interno":
{ Args: { "p_dispatch_secret": string,"p_dispatch_url": string }; Returns: boolean
                           },
"consultar_servicio_google_maps":
{ Args: { "p_mes"?: string,"p_servicio": string }; Returns: Json
                           },
"cotizar_envio":
{ Args: { "p_cliente_id": string,"p_destino_direccion": string,"p_destino_lat": number,"p_destino_lng": number,"p_destino_place_id"?: string,"p_distancia_m": number,"p_duracion_seg": number,"p_origen_direccion": string,"p_origen_lat": number,"p_origen_lng": number,"p_origen_place_id"?: string,"p_ruta_geojson": Json }; Returns: Json
                           },
"crear_envio":
{ Args: { "p_cotizacion_id": string,"p_descripcion_paquete": string,"p_destinatario_nombre": string,"p_destinatario_telefono": string }; Returns: Json
                           },
"crear_intento_pago_cuenta_corriente":
{ Args: { "p_monto_centavos": number }; Returns: Json
                           },
"disparar_despachador_outbox":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ejecutar_tareas_cuenta_corriente":
{ Args: { "p_ahora"?: string }; Returns: Json
                           },
"eliminar_suscripcion_push":
{ Args: { "p_endpoint"?: string }; Returns: Json
                           },
"encolar_cierre_mensual_comercios":
{ Args: { "p_ahora"?: string }; Returns: Json
                           },
"encolar_resumen_semanal_comercios":
{ Args: { "p_ahora"?: string }; Returns: Json
                           },
"entregar_envio":
{ Args: { "p_envio_id": string,"p_pin": string }; Returns: Json
                           },
"es_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"esta_en_franja_critica":
{ Args: { "p_franjas": Json,"p_momento"?: string }; Returns: boolean
                           },
"expirar_envios":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fallar_tarea_saliente":
{ Args: { "p_error": string,"p_reintentable"?: boolean,"p_tarea_id": string }; Returns: Json
                           },
"forzar_estado_admin":
{ Args: { "p_envio_id": string,"p_estado_destino": Database["public"]['Enums']["estado_envio"],"p_liquidar": boolean,"p_motivo": string,"p_reembolsar": boolean }; Returns: Json
                           },
"generar_ofertas":
{ Args: { "p_envio_id"?: string }; Returns: number
                           },
"generar_ofertas_para_motociclista":
{ Args: { "p_motociclista_id": string }; Returns: number
                           },
"invalidar_suscripcion_push":
{ Args: { "p_suscripcion_id": string }; Returns: boolean
                           },
"liberar_tareas_salientes":
{ Args: { "p_tarea_ids": (string)[] }; Returns: number
                           },
"limpiar_coordenadas_antiguas":
{ Args: { "p_dias"?: number }; Returns: Json
                           },
"liquidar_envio":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"listar_ciudades_activas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"motociclista_elegible":
{ Args: { "p_motociclista_id": string }; Returns: boolean
                           },
"motociclista_en_ciudad_del_envio":
{ Args: { "p_envio_id": string,"p_motociclista_id": string }; Returns: boolean
                           },
"no_entregar_envio":
{ Args: { "p_envio_id": string,"p_motivo"?: string }; Returns: Json
                           },
"obtener_comprobante_envio":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"obtener_datos_cobro":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_destinos_recientes_cliente":
{ Args: { "p_limite"?: number }; Returns: Json
                           },
"obtener_email_perfil":
{ Args: { "p_perfil_id": string }; Returns: {
              "email": string,"nombre": string,"perfil_id": string
            }[]
                           },
"obtener_emails_admin":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"nombre": string,"perfil_id": string
            }[]
                           },
"obtener_envio_activo_motociclista":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_envio_cliente":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"obtener_estado_google_maps":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_estado_motociclista":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_estado_push_usuario":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_ganancias_motociclista":
{ Args: { "p_limite_viajes"?: number,"p_offset_viajes"?: number }; Returns: Json
                           },
"obtener_gasto_mensual_comercio":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_historial_cliente":
{ Args: { "p_limite"?: number,"p_offset"?: number }; Returns: Json
                           },
"obtener_ofertas_cercanas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_origen_comercio":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_pagos_motociclista":
{ Args: { "p_limit"?: number,"p_offset"?: number }; Returns: Json
                           },
"obtener_resumen_cuenta_corriente_comercio":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"_evaluar_calificaciones_bajas":
{ Args: { "p_ahora"?: string,"p_motociclista_id"?: string }; Returns: Json
                           },
"calificar_envio":
{ Args: { "p_comentario"?: string,"p_envio_id": string,"p_estrellas": number,"p_motivos"?: string[] }; Returns: Json
                           },
"enviar_advertencia_calificacion_admin":
{ Args: { "p_mensaje"?: string,"p_motociclista_id": string }; Returns: Json
                           },
"evaluar_calificaciones_diaria":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_mi_calificacion_motociclista":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"obtener_mis_calificaciones_cliente":
{ Args: { "p_envio_ids"?: string[] }; Returns: Json
                           },
"obtener_ranking_admin":
{ Args: { "p_ciudad_id"?: string }; Returns: Json
                           },
"obtener_ranking_motociclistas":
{ Args: { "p_ciudad_id"?: string }; Returns: Json
                           },
"obtener_resumen_calificacion_motociclista":
{ Args: { "p_motociclista_id": string }; Returns: Json
                           },
"ocultar_comentario_calificacion":
{ Args: { "p_calificacion_id": string,"p_oculto"?: boolean }; Returns: Json
                           },
"obtener_seguimiento_vivo_cliente":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"pasar_oferta":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"procesar_pago_cuenta_corriente_mp":
{ Args: { "p_contracargo"?: boolean,"p_estado": string,"p_estado_detalle": string,"p_moneda"?: string,"p_monto_centavos": number,"p_monto_devuelto_centavos"?: number,"p_mp_order_id": string,"p_mp_payment_id": string,"p_pago_cc_id": string,"p_payload_resumen"?: Json }; Returns: Json
                           },
"procesar_pago_mercadopago":
{ Args: { "p_contracargo"?: boolean,"p_envio_id": string,"p_estado": string,"p_estado_detalle": string,"p_moneda"?: string,"p_monto_centavos": number,"p_monto_devuelto_centavos"?: number,"p_mp_payment_id": string,"p_mp_preference_id": string,"p_payload_resumen"?: Json }; Returns: Json
                           },
"procesar_vencimientos_cuenta_corriente":
{ Args: { "p_ahora"?: string }; Returns: Json
                           },
"punto_en_zona_servicio":
{ Args: { "p_lat": number,"p_lng": number }; Returns: Json
                           },
"radio_busqueda_vigente_m":
{ Args: { "p_buscando_desde": string,"p_momento"?: string }; Returns: number
                           },
"reconciliar_reembolso_despacho":
{ Args: { "p_error_detalle"?: string,"p_estado": string,"p_mp_refund_id"?: string,"p_reembolso_id": string,"p_reintentable"?: boolean,"p_tarea_id": string }; Returns: Json
                           },
"registrar_comercio":
{ Args: { "p_condicion_iva": string,"p_cuit": string,"p_direccion": string,"p_nombre": string,"p_nombre_comercio": string,"p_telefono": string }; Returns: Json
                           },
"registrar_motociclista":
{ Args: { "p_cvu_cbu": string,"p_dni_foto_path": string,"p_dni_numero": string,"p_nombre": string,"p_telefono": string }; Returns: Json
                           },
"registrar_particular":
{ Args: { "p_nombre": string,"p_telefono": string }; Returns: Json
                           },
"registrar_suscripcion_push":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_user_agent"?: string }; Returns: Json
                           },
"registrar_uso_google_maps":
{ Args: { "p_cantidad"?: number,"p_mes"?: string,"p_servicio": string }; Returns: Json
                           },
"reportar_ubicacion_motociclista":
{ Args: { "p_lat": number,"p_lng": number,"p_rumbo"?: number }; Returns: Json
                           },
"retirar_envio":
{ Args: { "p_envio_id": string }; Returns: Json
                           },
"tomar_tareas_salientes":
{ Args: { "p_lease_segundos"?: number,"p_limite"?: number }; Returns: {
              "actualizado_en": string,
"bloqueada_hasta": string | null,
"clave_idempotencia": string,
"creado_en": string,
"destinatario_id": string | null,
"disponible_en": string,
"envio_id": string | null,
"estado": string,
"id": string,
"intentos": number,
"max_intentos": number,
"oferta_id": string | null,
"payload": NonNullable<Json>,
"procesada_en": string | null,
"reembolso_id": string | null,
"tipo": string,
"ultimo_error": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "tareas_salientes"
        isOneToOne: false
        isSetofReturn: true
      } }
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
