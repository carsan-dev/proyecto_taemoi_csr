import { ChangeDetectionStrategy, Component } from '@angular/core';

/** «Lo que dicen quienes entrenan aquí»: valoración de Google, tres reseñas y cuatro fotos clavadas. */
@Component({
  selector: 'app-escaparate-resenas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-resenas.component.html',
  styleUrl: './escaparate-resenas.component.scss',
})
export class EscaparateResenasComponent {
  /** Ficha de Google de la escuela (la misma que enlaza la home de hoy). */
  readonly enlaceGoogle =
    "https://www.google.com/maps/place/Club+Moi's+Kim+Do/@37.3687365,-6.1606214,17z/data=!4m8!3m7!1s0xd1211665f2d8fbb:0x8db196e36ecfe0ff!8m2!3d37.3682568!4d-6.1607791!9m1!1b1!16s%2Fg%2F11c1t14c5r";
}
