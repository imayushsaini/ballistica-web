import { Component, Inject, NgModule, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute, RouterModule, Routes } from '@angular/router';
import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { SEOServiceService } from 'src/app/services/seoservice.service';
import { BannerModule } from 'src/app/shared/banner/banner.component';

export interface PrerequisiteFile {
  name: string;
  description: string;
  source: string;
  destination: string;
}

export interface FaqItem {
  question: string;
  answer: string;
  open: boolean;
}

@Component({
  selector: 'app-playstation-port',
  templateUrl: './playstation.component.html',
  styleUrls: ['./playstation.component.scss'],
})
export class PlayStationComponent implements OnInit, OnDestroy {
  readonly githubRepoUrl = 'https://github.com/imayushsaini/bs4ps';
  readonly youtubeWatchUrl = 'https://www.youtube.com/watch?v=THZctvlSKSw';
  readonly youtubeEmbedUrl = 'https://www.youtube-nocookie.com/embed/THZctvlSKSw';
  readonly safeVideoUrl: SafeResourceUrl;
  readonly targetSprxPath = '/data/self/common/lib';
  readonly pigletSprxName = 'libScePigletv2VSH.sprx';
  readonly shaccSprxName = 'libSceShaccVSH.sprx';

  copiedKey: string | null = null;
  activeInstallTab: 'ftp' | 'usb' = 'ftp';

  readonly prerequisiteFiles: PrerequisiteFile[] = [
    {
      name: 'libScePigletv2VSH.sprx',
      description: 'PlayStation GLES 2.0 / Piglet graphics runtime library required for hardware rendering.',
      source: 'Firmware 4.74 Devkit',
      destination: '/data/self/system/common/lib/libScePigletv2VSH.sprx',
    },
    {
      name: 'libSceShaccVSH.sprx',
      description: 'PlayStation Shader Compiler runtime required to compile and link shader pipelines.',
      source: 'Firmware 4.74 Devkit',
      destination: '/data/self/system/common/lib/libSceShaccVSH.sprx',
    },
  ];

  readonly portSpecs = [
    { label: 'Target Platform', value: 'PlayStation 4 (PS4 / PS4 Slim / PS4 Pro)', icon: 'sports_esports' },
    { label: 'Firmware Tested', value: 'PS4 FW 13.52 (Compatible with 5.05 - 13.52+)', icon: 'verified' },
    { label: 'Environment', value: 'GoldHEN Homebrew Enabler', icon: 'security' },
    { label: 'Target Framerate', value: 'Rock-Solid 60 FPS', icon: 'speed' },
    { label: 'Resolution', value: '1080p Full HD (60Hz)', icon: 'tv' },
    { label: 'Controller Support', value: 'DualShock 4 with Working Haptics / Rumble', icon: 'vibration' },
    { label: 'Multiplayer', value: 'Local 1-8 Players (Shared Screen Couch Party)', icon: 'groups' },
    { label: 'Package Type', value: 'Unofficial FPKG / OpenOrbis Homebrew', icon: 'folder_zip' },
  ];

  faqs: FaqItem[] = [
    {
      question: 'Why does the game crash at startup or stay on a black screen (CE-34878-0)?',
      answer:
        'This almost always indicates that the two devkit SPRX files (libScePigletv2VSH.sprx and libSceShaccVSH.sprx) are missing or in the wrong folder. PS4 retail firmware does not bundle user-accessible OpenGL ES 2 / Piglet libraries. You MUST place both files into "/data/self/common/lib/" using FTP or a PS4 file manager (e.g., PS4-Explorer or Apollo Save Tool).',
      open: true,
    },
    {
      question: 'Where can I find libScePigletv2VSH.sprx and libSceShaccVSH.sprx?',
      answer:
        'These two proprietary system libraries originate from the PlayStation 4 Firmware 4.74 Devkit. Due to copyright policies, they cannot be bundled directly inside the PKG file. You must legally extract or acquire them from your devkit firmware dump and upload them to your console.',
      open: false,
    },
    {
      question: 'Does controller vibration (rumble / haptics) work on DualShock 4?',
      answer:
        'Yes! The port specifically interfaces with the DualShock 4 motor drivers. Explosions, punches, bomb throw recoil, and impact events produce native vibration feedback on your DualShock 4 controller.',
      open: false,
    },
    {
      question: 'Which PlayStation 4 firmware versions are supported?',
      answer:
        'The port was primarily developed and verified on PlayStation 4 firmware 13.52 running GoldHEN. Because it relies on standard userland devkit SPRX libraries in /data/self/common/lib, it is broadly compatible across all jailbreakable firmwares supported by GoldHEN (including 5.05, 6.72, 9.00, 11.00, and 13.52).',
      open: false,
    },
    {
      question: 'Is this an official release on the PlayStation Store?',
      answer:
        'No. BombSquad for PS4 is an unofficial community homebrew port designed specifically for modified/jailbroken PlayStation consoles running homebrew enablers like GoldHEN. It is completely free and open source on GitHub.',
      open: false,
    },
    {
      question: 'Can I connect up to 8 controllers for local multiplayer?',
      answer:
        'Yes! You can connect multiple DualShock 4 wireless gamepads or compatible USB controllers to your PS4. BombSquad will recognize each connected controller as a separate player for epic couch party battles.',
      open: false,
    },
  ];

  private jsonLdScriptEl: HTMLScriptElement | null = null;

  constructor(
    private seoService: SEOServiceService,
    private activatedRoute: ActivatedRoute,
    private snackBar: MatSnackBar,
    private sanitizer: DomSanitizer,
    @Inject(DOCUMENT) private document: Document,
    @Inject(PLATFORM_ID) private platformId: Object,
  ) {
    this.safeVideoUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
      'https://www.youtube-nocookie.com/embed/THZctvlSKSw?rel=0',
    );
  }

  ngOnInit(): void {
    const title = 'BombSquad PS4 Homebrew Port (PlayStation 4) — 60FPS, Haptics & Download | BCS';
    const description =
      'Download the unofficial BombSquad homebrew port for jailbroken PlayStation 4 running GoldHEN. Experience 60 FPS gameplay, native DualShock 4 rumble/haptics, and local multiplayer. Complete step-by-step devkit SPRX and PKG setup guide.';
    const ogUrl = 'https://bombsquad-community.web.app/playstation';
    const keywords =
      'bombsquad ps4, bombsquad playstation 4, ps4 homebrew port, bombsquad jailbreak, goldhen ps4, firmware 13.52 goldhen, libScePigletv2VSH.sprx, libSceShaccVSH.sprx, data self common lib, bombsquad pkg download, dualshock 4 haptics, ballistica ps4, homebrew party game';

    this.seoService.updateTitle(title);
    this.seoService.updateDescription(description);
    this.seoService.updateOgUrl(ogUrl);
    this.seoService.updateKeywords(keywords);

    this.injectStructuredData();
  }

  ngOnDestroy(): void {
    if (this.jsonLdScriptEl && this.jsonLdScriptEl.parentNode) {
      this.jsonLdScriptEl.parentNode.removeChild(this.jsonLdScriptEl);
    }
  }

  copyToClipboard(text: string, key: string): void {
    if (isPlatformBrowser(this.platformId) && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(
        () => {
          this.copiedKey = key;
          this.snackBar.open(`Copied: "${text}"`, 'Dismiss', {
            duration: 2500,
            horizontalPosition: 'right',
            verticalPosition: 'bottom',
          });
          setTimeout(() => {
            if (this.copiedKey === key) {
              this.copiedKey = null;
            }
          }, 2500);
        },
        () => {
          this.snackBar.open('Unable to copy to clipboard', '', { duration: 2000 });
        },
      );
    }
  }

  toggleFaq(item: FaqItem): void {
    item.open = !item.open;
  }

  private injectStructuredData(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    try {
      const schema = {
        '@context': 'https://schema.org',
        '@type': 'VideoGame',
        name: 'BombSquad PlayStation 4 Homebrew Port',
        alternateName: ['bs4ps', 'BombSquad PS4'],
        description:
          'Unofficial community port of BombSquad for jailbroken PlayStation 4 consoles running GoldHEN with 60 FPS graphics and DualShock 4 haptic vibration.',
        operatingSystem: 'PlayStation 4 Orbis OS (GoldHEN Homebrew)',
        applicationCategory: 'GameApplication',
        gamePlatform: ['PlayStation 4', 'PlayStation 4 Pro'],
        author: {
          '@type': 'Person',
          name: 'Ayush Saini',
          url: 'https://github.com/imayushsaini',
        },
        url: 'https://bombsquad-community.web.app/playstation',
        downloadUrl: 'https://github.com/imayushsaini/bs4ps',
        genre: ['Party Game', 'Arcade', 'Action', 'Multiplayer'],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
      };

      this.jsonLdScriptEl = this.document.createElement('script');
      this.jsonLdScriptEl.type = 'application/ld+json';
      this.jsonLdScriptEl.text = JSON.stringify(schema);
      this.document.head.appendChild(this.jsonLdScriptEl);
    } catch (err) {
      console.warn('Could not inject PlayStation JSON-LD structured data', err);
    }
  }
}

const routes: Routes = [{ path: '', component: PlayStationComponent }];

@NgModule({
  imports: [
    CommonModule,
    RouterModule.forChild(routes),
    MatButtonModule,
    MatIconModule,
    MatSnackBarModule,
    BannerModule,
  ],
  exports: [PlayStationComponent],
  declarations: [PlayStationComponent],
})
export class PlayStationModule {}
