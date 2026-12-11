package com.taemoi.project.plataforma;

import com.taemoi.project.entities.RolMembresia;

/**
 * Respuesta de «Darme acceso» ({@code POST /api/plataforma/escuelas/{organizacionId}/acceso}): la escuela en la que el
 * superadmin tiene ya su membresía activa y el rol ({@code PROPIETARIO}).
 */
public record AccesoEscuelaDTO(Long organizacionId, String nombre, RolMembresia rol) {
}
