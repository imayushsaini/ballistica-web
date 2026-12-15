import { TestBed } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { ModsService } from './mods.service';

describe('ModsService', () => {
  let service: ModsService;
  let httpMock: HttpTestingController;

  const mockMapsJson = {
    name: 'Maps',
    plugins: {
      forest_v2: {
        description: 'A better looking land with some trees',
        external_url: '',
        authors: [{ name: 'Startingbat' }],
        versions: {
          '1.0.1': {
            api_version: 9,
            commit_sha: '64a0708d',
            released_on: '15-12-2026',
            md5sum: 'abc',
          },
          '1.0.0': {
            api_version: 9,
            commit_sha: '4a20493',
            released_on: '22-01-2026',
            md5sum: 'def',
          },
        },
      },
    },
  };

  const mockMinigamesJson = {
    name: 'Minigames',
    plugins: {
      meteor_shower: {
        description: 'Survive falling meteors',
        external_url: '',
        authors: [{ name: 'Eric' }],
        versions: {
          '1.0.0': {
            api_version: 9,
            commit_sha: '111aaaa',
            released_on: '10-11-2026',
            md5sum: 'ghi',
          },
        },
      },
    },
  };

  const mockUtilitiesJson = {
    name: 'Utilities',
    plugins: {
      flashback: {
        description: 'View, trim and export clips',
        external_url: 'https://BroBordd.github.io/byBordd',
        authors: [{ name: 'BrotherBoard' }],
        versions: {
          '1.1.0': {
            api_version: 9,
            min_engine_build: 23068,
            commit_sha: '72412fc1',
            released_on: '14-12-2026',
            md5sum: 'jkl',
          },
        },
      },
    },
  };

  const mockApiResponse = {
    mods: [
      {
        messageId: '1572582963940565103',
        attachments: [{ fileName: 'team_protect.py', fileId: 'file123' }],
        description: 'Reflect teammate bombs',
        uploadedOn: '2026-11-18T12:03:15.782Z',
        uploaderUsername: 'Top 3mk',
      },
      {
        messageId: '1567517149071671316',
        attachments: [{ fileName: 'old_mod.py', fileId: 'file456' }],
        description: 'Older community mod',
        uploadedOn: '2026-11-04T12:33:31.399Z',
        uploaderUsername: 'Creator',
      },
    ],
    total: 2,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [ModsService],
    });
    service = TestBed.inject(ModsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function flushPlugmanIndexes() {
    httpMock
      .expectOne(
        'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/main/plugins/maps.json',
      )
      .flush(mockMapsJson);
    httpMock
      .expectOne(
        'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/main/plugins/minigames.json',
      )
      .flush(mockMinigamesJson);
    httpMock
      .expectOne(
        'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/main/plugins/utilities.json',
      )
      .flush(mockUtilitiesJson);
  }

  it('should query only the community API when includePlugman is false', () => {
    let result: any;
    service
      .queryMods({ size: 12, page: 0, key: '', includePlugman: false })
      .subscribe((res) => (result = res));

    const req = httpMock.expectOne(
      'https://mods.69420555.xyz/mods?page=0&size=12&key=',
    );
    req.flush(mockApiResponse);

    expect(result.total).toBe(2);
    expect(result.mods.length).toBe(2);
    expect(result.mods[0].title).toBe('team_protect.py');
    expect(result.mods[0].source).toBe('api');
  });

  it('should merge API and Plugman mods ordered by date descending and cache results', () => {
    let result: any;
    service
      .queryMods({ size: 12, page: 0, key: '', includePlugman: true })
      .subscribe((res) => (result = res));

    flushPlugmanIndexes();
    httpMock
      .expectOne('https://mods.69420555.xyz/mods?page=0&size=100&key=')
      .flush(mockApiResponse);

    expect(result.total).toBe(5);
    expect(result.mods.map((m: any) => m.title)).toEqual([
      'forest_v2.py', // 2026-12-15
      'flashback.py', // 2026-12-14
      'team_protect.py', // 2026-11-18
      'meteor_shower.py', // 2026-11-10
      'old_mod.py', // 2026-11-04
    ]);
    expect(result.categoryCounts).toEqual({
      all: 5,
      maps: 1,
      minigames: 1,
      utilities: 1,
    });

    // Second query for category 'utilities' should use cached Plugman data and make 0 HTTP calls
    let utilResult: any;
    service
      .queryMods({
        size: 12,
        page: 0,
        key: '',
        includePlugman: true,
        category: 'utilities',
      })
      .subscribe((res) => (utilResult = res));

    expect(utilResult.total).toBe(1);
    expect(utilResult.mods[0].title).toBe('flashback.py');
    expect(utilResult.mods[0].category).toBe('Utilities');
  });

  it('should resolve Plugman mod by ID with all sorted versions for version selection', () => {
    let mod: any;
    service.getModById('plugman-maps-forest_v2').subscribe((m) => (mod = m));

    flushPlugmanIndexes();

    expect(mod).toBeTruthy();
    expect(mod.title).toBe('forest_v2.py');
    expect(mod.versions.length).toBe(2);
    expect(mod.versions[0].version).toBe('1.0.1');
    expect(mod.versions[0].rawUrl).toBe(
      'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/64a0708d/plugins/maps/forest_v2.py',
    );
    expect(mod.versions[1].version).toBe('1.0.0');
    expect(mod.versions[1].rawUrl).toBe(
      'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/4a20493/plugins/maps/forest_v2.py',
    );
  });

  it('should download Plugman raw URL directly and API fileId via getFile', () => {
    service
      .downloadMod(
        'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/72412fc1/plugins/utilities/flashback.py',
      )
      .subscribe();
    const ghReq = httpMock.expectOne(
      'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/72412fc1/plugins/utilities/flashback.py',
    );
    expect(ghReq.request.responseType).toBe('blob');
    ghReq.flush(new Blob(['# python'], { type: 'text/plain' }));

    service.downloadMod('abc123').subscribe();
    const apiReq = httpMock.expectOne(
      'https://mods.69420555.xyz/getFile?fileId=abc123',
    );
    expect(apiReq.request.responseType).toBe('blob');
    apiReq.flush(new Blob(['# python'], { type: 'text/plain' }));
  });
});
