import { Component, Injectable, NgModule, OnDestroy, OnInit } from '@angular/core';
import { MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { ActivatedRoute, Router, RouterModule, Routes } from '@angular/router';

import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatCheckboxModule } from '@angular/material/checkbox';

import { Subject, merge, of } from 'rxjs';
import {
  catchError,
  debounceTime,
  switchMap,
  takeUntil,
} from 'rxjs/operators';
import {
  ModCategoryFilter,
  ModsQueryResult,
  ModsService,
} from 'src/app/services/mods.service';
import { SEOServiceService } from 'src/app/services/seoservice.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatInputModule } from '@angular/material/input';
import { WorkspaceService } from 'src/app/services/workspace.service';
import { Banner } from 'src/app/models/model';
import { BannerModule } from 'src/app/shared/banner/banner.component';

@Injectable()
export class MyCustomPaginatorIntl implements MatPaginatorIntl {
  changes = new Subject<void>();

  firstPageLabel = $localize`First page`;
  itemsPerPageLabel = $localize`Items per page:`;
  lastPageLabel = $localize`Last page`;

  nextPageLabel = 'Next page';
  previousPageLabel = 'Previous page';

  getRangeLabel(page: number, pageSize: number, length: number): string {
    if (length === 0) {
      return $localize`Page 1 of 1`;
    }
    const amountPages = Math.ceil(length / pageSize);
    return $localize`Page ${page + 1} of ${amountPages}`;
  }
}

@Component({
  selector: 'app-mods',
  templateUrl: './mods.component.html',
  styleUrls: ['./mods.component.scss'],
})
export class ModsComponent implements OnInit, OnDestroy {
  value = '';
  totalRows = 0;
  pageSize = 12;
  currentPage = 0;
  pageSizeOptions: number[] = [12, 24, 48, 96];
  mods: any[] = [];
  isLoading: boolean = true;
  includePlugman: boolean = true;
  selectedCategory: ModCategoryFilter = 'all';
  categoryCounts = {
    all: 0,
    maps: 0,
    minigames: 0,
    utilities: 0,
  };
  banner: Banner;

  private searchTrigger$ = new Subject<void>();
  private immediateTrigger$ = new Subject<void>();
  private destroy$ = new Subject<void>();

  constructor(
    private modsService: ModsService,
    private router: Router,
    private route: ActivatedRoute,
    private _seoService: SEOServiceService,
    private activatedRoute: ActivatedRoute,
    private workspace: WorkspaceService,
  ) {
    this.banner = new Banner(
      'ca-pub-7561471327972639',
      1688169659,
      'fluid',
      '-6t+ed+2i-1n-4w',
      true,
    );
  }

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const key = qp.get('q');
    const page = qp.get('page');
    const page_size = qp.get('size');
    const plugman = qp.get('plugman');
    const category = qp.get('category') as ModCategoryFilter | null;

    this.value = key ? key : '';
    this.pageSize = Number(page_size) ? Number(page_size) : 12;
    this.includePlugman = plugman !== 'false' && plugman !== '0';

    if (
      this.includePlugman &&
      (category === 'maps' || category === 'minigames' || category === 'utilities')
    ) {
      this.selectedCategory = category;
    } else {
      this.selectedCategory = 'all';
    }

    if (page !== null && page !== undefined && !isNaN(Number(page))) {
      this.currentPage = Number(page);
    } else if (this.value || this.includePlugman) {
      this.currentPage = 0;
    } else {
      // Fresh landing on /mods: pick a random start page between 0, 1, 2, 3
      this.currentPage = typeof window !== 'undefined' ? Math.floor(Math.random() * 4) : 0;
    }

    merge(
      this.searchTrigger$.pipe(debounceTime(300)),
      this.immediateTrigger$,
    )
      .pipe(
        switchMap(() => {
          this.isLoading = true;
          return this.modsService
            .queryMods({
              size: this.pageSize,
              page: this.currentPage,
              key: this.value,
              includePlugman: this.includePlugman,
              category: this.selectedCategory,
            })
            .pipe(
              catchError((err) => {
                console.error('Error fetching mods:', err);
                return of<ModsQueryResult>({ mods: [], total: 0 });
              }),
            );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((result) => {
        this.isLoading = false;
        this.mods = result.mods || [];
        this.totalRows = result.total || 0;
        if (result.categoryCounts) {
          this.categoryCounts = result.categoryCounts;
        }
      });

    this.immediateTrigger$.next();

    var rt = this.getChild(this.activatedRoute);

    rt.data.subscribe((data: any) => {
      this._seoService.updateTitle(data.title);
      this._seoService.updateOgUrl(data.ogUrl);
      //Updating Description tag dynamically with title
      this._seoService.updateDescription(data.description);
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  getChild(activatedRoute: ActivatedRoute): any {
    if (activatedRoute.firstChild) {
      return this.getChild(activatedRoute.firstChild);
    } else {
      return activatedRoute;
    }
  }

  pageChanged(event: PageEvent) {
    this.pageSize = event.pageSize;
    this.currentPage = event.pageIndex;
    this.syncQueryParams();
    this.immediateTrigger$.next();
  }

  openModPage(mod: any) {
    this.router.navigate(['/mods/' + mod.messageId], {
      queryParams: this.buildQueryParams(true),
      state: { mod },
    });
  }

  valueChange(_event: any) {
    this.currentPage = 0;
    this.syncQueryParams();
    this.searchTrigger$.next();
  }

  resetSearch() {
    this.value = '';
    this.currentPage = 0;
    this.syncQueryParams();
    this.immediateTrigger$.next();
  }

  onPlugmanToggle(checked: boolean) {
    this.includePlugman = checked;
    if (!checked) {
      this.selectedCategory = 'all';
    }
    this.currentPage = 0;
    this.syncQueryParams();
    this.immediateTrigger$.next();
  }

  selectCategory(category: ModCategoryFilter) {
    if (this.selectedCategory === category) return;
    this.selectedCategory = category;
    this.currentPage = 0;
    this.syncQueryParams();
    this.immediateTrigger$.next();
  }

  trackByModId(_index: number, mod: any): string {
    return mod?.messageId || String(_index);
  }

  private buildQueryParams(includePageAndSize: boolean): Record<string, any> {
    const params: Record<string, any> = {};
    if (this.value) params['q'] = this.value;
    if (includePageAndSize || this.currentPage > 0) {
      params['page'] = this.currentPage;
    }
    if (includePageAndSize || this.pageSize !== 12) {
      params['size'] = this.pageSize;
    }
    if (!this.includePlugman) {
      params['plugman'] = 'false';
    } else if (this.selectedCategory !== 'all') {
      params['category'] = this.selectedCategory;
    }
    return params;
  }

  private syncQueryParams() {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.buildQueryParams(false),
      replaceUrl: true,
    });
  }
}

const routes: Routes = [{ path: '', component: ModsComponent }];

@NgModule({
  imports: [
    CommonModule,
    RouterModule.forChild(routes),
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatIconModule,
    MatCheckboxModule,
    BannerModule,
    FormsModule,
  ],
  exports: [ModsComponent],
  declarations: [ModsComponent],
  providers: [],
})
export class ModsModule {}
