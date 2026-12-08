import { AfterViewInit, Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';
import {
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SettingsService } from '../../services/settings.service';
import { formatCpf } from '../../validators/cnpj.validator';
import { formatPhone, phoneValidator } from '../../validators/phone.validator';

export type ProfileTabType = 'details' | 'contacts' | 'authority' | 'history';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, RouterLink, StatusBadgeComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements AfterViewInit {
  @ViewChild('profileSignatureCanvas') signatureCanvasRef?: ElementRef<HTMLCanvasElement>;
  private readonly fb = inject(FormBuilder);
  readonly settingsService = inject(SettingsService);

  private readonly route = inject(ActivatedRoute);

  /** Seções exibidas: "Meus dados" (detalhes + contatos) ou "Minha alçada" (alçada + histórico). */
  readonly sections: ProfileTabType[] =
    (this.route.snapshot.data['sections'] as ProfileTabType[] | undefined) ?? ['details', 'contacts'];
  readonly isAuthorityPage = this.sections.includes('authority');
  readonly savedFeedback = signal(false);
  readonly newContactEmail = signal('');
  readonly emailError = signal('');
  readonly hasProfileSignature = signal(false);
  readonly signatureSavedMessage = signal(false);

  private isDrawingSignature = false;
  private sigCtx: CanvasRenderingContext2D | null = null;

  readonly avatarColors = [
    '#0f172a',
    '#644ef3',
    '#0284c7',
    '#059669',
    '#d97706',
    '#e11d48',
  ];

  readonly user = this.settingsService.userProfile;

  readonly initials = computed(() => {
    const full = this.user().fullName || 'U';
    return full
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  });

  readonly formattedLimit = computed(() =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(this.user().approvalLimit),
  );

  readonly formattedLastAccess = computed(() =>
    new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(this.user().lastAccess),
  );

  readonly form = this.fb.nonNullable.group({
    displayName: [this.user().displayName, Validators.required],
    fullName: [this.user().fullName, Validators.required],
    cpf: [this.user().cpf, Validators.required],
    bio: [this.user().bio],
    email: [this.user().email, [Validators.required, Validators.email]],
    phone: [this.user().phone, [Validators.required, phoneValidator]],
    location: [this.user().location],
    timezone: [this.user().timezone],
    signatureStyle: [this.user().signatureStyle],
  });

  showSection(section: ProfileTabType): boolean {
    return this.sections.includes(section);
  }

  selectAvatarColor(color: string): void {
    this.settingsService.updateUserProfile({ avatarColor: color });
    this.savedFeedback.set(true);
  }

  maskPhone(): void {
    const ctrl = this.form.controls.phone;
    ctrl.setValue(formatPhone(ctrl.value), { emitEvent: false });
  }

  maskUserCpf(): void {
    const ctrl = this.form.controls.cpf;
    ctrl.setValue(formatCpf(ctrl.value), { emitEvent: false });
  }

  addEmail(): void {
    const raw = this.newContactEmail().trim();
    if (!raw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      this.emailError.set('Informe um endereço de e-mail válido.');
      return;
    }
    const ok = this.settingsService.addContactEmail(raw);
    if (!ok) {
      this.emailError.set('Este e-mail já está cadastrado na sua conta.');
      return;
    }
    this.newContactEmail.set('');
    this.emailError.set('');
  }

  removeEmail(email: string): void {
    this.settingsService.removeContactEmail(email);
  }

  makePrimaryEmail(email: string): void {
    this.settingsService.setPrimaryEmail(email);
    this.form.controls.email.setValue(email);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const val = this.form.getRawValue();
    this.settingsService.updateUserProfile({
      displayName: val.displayName,
      fullName: val.fullName,
      cpf: val.cpf,
      bio: val.bio,
      email: val.email,
      phone: val.phone,
      location: val.location,
      timezone: val.timezone,
      signatureStyle: val.signatureStyle,
    });
    this.form.markAsPristine();
    this.savedFeedback.set(true);
  }

  discard(): void {
    const current = this.user();
    this.form.reset({
      displayName: current.displayName,
      fullName: current.fullName,
      cpf: current.cpf,
      bio: current.bio,
      email: current.email,
      phone: current.phone,
      location: current.location,
      timezone: current.timezone,
      signatureStyle: current.signatureStyle,
    });
    this.savedFeedback.set(false);
  }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  }

  ngAfterViewInit(): void {
    if (!this.isAuthorityPage || !this.signatureCanvasRef) return;
    const canvas = this.signatureCanvasRef.nativeElement;
    this.sigCtx = canvas.getContext('2d');
    if (!this.sigCtx) return;

    this.sigCtx.lineWidth = 2.4;
    this.sigCtx.lineCap = 'round';
    this.sigCtx.lineJoin = 'round';
    this.sigCtx.strokeStyle = '#0f172a';

    const saved = this.user().savedSignatureDataUrl;
    if (saved && typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        if (!this.sigCtx) return;
        this.sigCtx.clearRect(0, 0, canvas.width, canvas.height);
        this.sigCtx.drawImage(img, 0, 0, canvas.width, canvas.height);
        this.hasProfileSignature.set(true);
      };
      img.src = saved;
    }
  }

  startSignatureDraw(event: MouseEvent | TouchEvent): void {
    if (!this.sigCtx || !this.signatureCanvasRef) return;
    this.isDrawingSignature = true;
    const pos = this.getSignatureCoords(event);
    this.sigCtx.beginPath();
    this.sigCtx.moveTo(pos.x, pos.y);
  }

  drawSignature(event: MouseEvent | TouchEvent): void {
    if (!this.isDrawingSignature || !this.sigCtx) return;
    event.preventDefault();
    const pos = this.getSignatureCoords(event);
    this.sigCtx.lineTo(pos.x, pos.y);
    this.sigCtx.stroke();
    this.hasProfileSignature.set(true);
    this.signatureSavedMessage.set(false);
  }

  stopSignatureDraw(): void {
    if (this.isDrawingSignature && this.sigCtx) {
      this.sigCtx.closePath();
    }
    this.isDrawingSignature = false;
  }

  clearProfileSignature(): void {
    if (this.sigCtx && this.signatureCanvasRef) {
      const canvas = this.signatureCanvasRef.nativeElement;
      this.sigCtx.clearRect(0, 0, canvas.width, canvas.height);
    }
    this.hasProfileSignature.set(false);
    this.settingsService.updateUserProfile({ savedSignatureDataUrl: null });
    this.signatureSavedMessage.set(true);
  }

  saveProfileSignature(): void {
    if (!this.signatureCanvasRef || !this.hasProfileSignature()) return;
    const dataUrl = this.signatureCanvasRef.nativeElement.toDataURL('image/png');
    this.settingsService.updateUserProfile({ savedSignatureDataUrl: dataUrl });
    this.signatureSavedMessage.set(true);
  }

  private getSignatureCoords(event: MouseEvent | TouchEvent): { x: number; y: number } {
    const canvas = this.signatureCanvasRef!.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in event ? event.touches[0].clientX : event.clientX;
    const clientY = 'touches' in event ? event.touches[0].clientY : event.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height,
    };
  }
}
