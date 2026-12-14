package com.taemoi.project.dtos.request;

import com.taemoi.project.entities.TipoCelebracion;

/** La celebración que la cuenta acaba de ver. {@code clave}: el año del cumpleaños o el id de la subida. */
public record CelebracionVistaRequest(TipoCelebracion tipo, Long clave) {
}
