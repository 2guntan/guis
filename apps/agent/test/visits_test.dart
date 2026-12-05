// Visites de suivi et visites prévues dans l'app (spec 2guntan/guis#54, ADR-0006).
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:guis/core/api.dart';
import 'package:guis/core/model/models.dart';
import 'package:guis/core/photos.dart';
import 'package:guis/core/services.dart';
import 'package:guis/features/fields/field_page.dart';
import 'package:guis/features/visits/visit_page.dart';
import 'package:guis/features/visits/visits_page.dart';
import 'package:guis/ui/theme.dart';

import 'fake_server.dart';

void main() {
  late FakeServer server;
  late AppServices services;
  const producer = Producer(id: 'p1', lastName: 'Diop', firstName: 'Awa', village: 'Mpal');
  final field = Field(id: 'f1', producerId: 'p1', name: 'Champ du puits');

  Widget app(Widget home) => MaterialApp(
    theme: guisTheme(),
    locale: const Locale('fr'),
    supportedLocales: const [Locale('fr')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    home: home,
  );

  Future<void> setUp(WidgetTester tester) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    server = FakeServer();
    server.producers['p1'] = {'id': 'p1', 'last_name': 'Diop', 'first_name': 'Awa', 'village': 'Mpal', 'source': 'import'};
    server.fields['f1'] = {'id': 'f1', 'producer_id': 'p1', 'name': 'Champ du puits', 'contour': [], 'photo_ids': []};
    server.plannedVisits['pv1'] = {
      'id': 'pv1', 'field_id': 'f1', 'producer_id': 'p1', 'due_on': '2027-01-10', 'reason': 'verification', 'note': 'Voir le producteur',
    };
    await tester.runAsync(() async {
      final dir = await Directory.systemTemp.createTemp('visits');
      services = await AppServices.open(dir, Api('https://guis.test', client: server.client));
      services.syncAfterSave = false;
      services.autoSyncEnabled = false;
      await services.signIn('770000001', 'motdepasse');
    });
  }

  Future<LocalPhoto> photo(WidgetTester tester) async {
    late LocalPhoto p;
    await tester.runAsync(() async {
      await services.photosDir.create(recursive: true);
      final f = await File('${services.photosDir.path}/vph.jpg').writeAsBytes([1, 2, 3]);
      p = LocalPhoto(id: 'vph', path: f.path, takenAt: DateTime(2027, 1, 12, 9));
    });
    return p;
  }

  Future<void> scrollTo(WidgetTester tester, Key key) => tester.scrollUntilVisible(
    find.byKey(key),
    200,
    scrollable: find.descendant(of: find.byKey(const Key('visit-form')), matching: find.byType(Scrollable)).first,
  );

  testWidgets('visites prévues reçues au chargement ; en retard en rouge ; ouvertes sur la visite', (tester) async {
    await setUp(tester);
    expect(services.plannedList.map((v) => v.id), ['pv1']);
    await tester.pumpWidget(app(VisitsPage(services: services, today: DateTime(2027, 1, 12))));
    await tester.pumpAndSettle();
    expect(find.text('Awa DIOP'), findsOneWidget);
    expect(find.text('Visite de vérification · en retard, prévue le 10/01/2027'), findsOneWidget);
    expect(find.text('Voir le producteur'), findsOneWidget);
    await tester.tap(find.byKey(const Key('planned-pv1')));
    await tester.pumpAndSettle();
    expect(find.text('Visite de vérification'), findsOneWidget);
    expect(find.byKey(const Key('cause-harvest_confirmed')), findsOneWidget, reason: 'vérification : cause à donner');
    expect(tester.takeException(), isNull);
  });

  testWidgets('visite : stade et photo obligatoires, récolte en sacs × poids, envoi après la photo', (tester) async {
    await setUp(tester);
    final ph = await photo(tester);
    final planned = services.plannedFor('f1').single;
    await tester.pumpWidget(
      app(
        VisitPage(
          services: services,
          field: services.fields['f1'] ?? field,
          planned: planned,
          photo: ph,
          locate: () async => (lat: 15.0495, lng: -16.9495, accuracy: 6.0),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('save-visit')));
    await tester.pumpAndSettle();
    expect(find.text('Choisissez le stade observé.'), findsOneWidget);

    await scrollTo(tester, const Key('stage-dry'));
    await tester.tap(find.byKey(const Key('stage-dry')));
    await scrollTo(tester, const Key('harvest-partial'));
    await tester.tap(find.byKey(const Key('harvest-partial')));
    await tester.pumpAndSettle();
    await scrollTo(tester, const Key('bags'));
    await tester.enterText(find.byKey(const Key('bags')), '12');
    await tester.enterText(find.byKey(const Key('bag-kg')), '50');
    await tester.pumpAndSettle();
    expect(find.text('Poids récolté : 600 kg'), findsOneWidget);
    await scrollTo(tester, const Key('cause-harvest_confirmed'));
    await tester.tap(find.byKey(const Key('cause-harvest_confirmed')));
    await tester.runAsync(() async {
      await tester.tap(find.byKey(const Key('save-visit')));
      await Future<void>.delayed(const Duration(milliseconds: 100));
    });
    await tester.pumpAndSettle();

    final entry = services.pending.single;
    expect(entry.path, startsWith('/api/app/visits/'));
    expect(entry.subjectId, 'p1', reason: 'derrière le producteur et son champ');
    expect(entry.payload['field_id'], 'f1');
    expect(entry.payload['stage'], 'dry');
    expect(entry.payload['harvest'], 'partial');
    expect(entry.payload['bags'], 12);
    expect(entry.payload['bag_kg'], 50);
    expect(entry.payload['lat'], 15.0495);
    expect(entry.payload['accuracy_m'], 6.0);
    expect(entry.payload['cause'], 'harvest_confirmed');
    expect(entry.payload['planned_visit_id'], 'pv1');
    expect(services.plannedList, isEmpty, reason: 'la visite prévue est faite sur le téléphone');

    // Hors ligne, un rechargement ne fait pas revenir la visite prévue tant que la visite n'est pas partie.
    await tester.runAsync(() => services.refresh());
    expect(services.plannedList, isEmpty);

    await tester.runAsync(() => services.sync(force: true));
    expect(server.photos.keys, contains('vph'));
    expect(server.visits.values.single['harvested_on'], isNotNull);
    expect(server.log.where((l) => l.contains('/api/photos/') || l.contains('/api/app/visits/')).map((l) => l.split(' /')[1].split('/')[1]), [
      'photos',
      'app',
    ], reason: 'la photo part avant la visite');
    expect(services.pending, isEmpty);
    expect(services.plannedList, isEmpty);
  });

  testWidgets('fiche champ : bouton de visite, « Faire la visite prévue » quand une visite est prévue', (tester) async {
    await setUp(tester);
    await tester.pumpWidget(app(FieldPage(services: services, producer: producer, field: services.fields['f1'])));
    await tester.pumpAndSettle();
    expect(find.text('Faire la visite prévue'), findsOneWidget);
    await tester.tap(find.byKey(const Key('new-visit')));
    await tester.pumpAndSettle();
    expect(find.byType(VisitPage), findsOneWidget);
    expect(find.text('Visite de vérification'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('texte agrandi ×2 : liste des visites et visite sans débordement', (tester) async {
    await setUp(tester);
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpWidget(app(VisitsPage(services: services, today: DateTime(2027, 1, 12))));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.tap(find.byKey(const Key('planned-pv1')));
    await tester.pumpAndSettle();
    await scrollTo(tester, const Key('harvest-full'));
    await tester.tap(find.byKey(const Key('harvest-full')));
    await tester.pumpAndSettle();
    await scrollTo(tester, const Key('visit-note'));
    expect(tester.takeException(), isNull);
  });
}
