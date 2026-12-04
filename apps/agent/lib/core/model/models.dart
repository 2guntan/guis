/// Données de la collecte, telles que gardées sur le téléphone et envoyées au serveur.
library;

import 'geo.dart';

export 'geo.dart';

String? _s(Object? v) => (v is String && v.trim().isNotEmpty) ? v : null;

/// Une ligne de semence reçue par un producteur.
class Seed {
  const Seed({required this.id, required this.variety, required this.quantityKg, this.receivedOn});

  final String id;
  final String variety;
  final double quantityKg;

  /// `AAAA-MM-JJ`.
  final String? receivedOn;

  Map<String, dynamic> toJson() => {'id': id, 'variety': variety, 'quantity_kg': quantityKg, 'received_on': receivedOn};

  factory Seed.fromJson(Map<String, dynamic> j) => Seed(
    id: j['id'] as String,
    variety: j['variety'] as String,
    quantityKg: (j['quantity_kg'] as num).toDouble(),
    receivedOn: _s(j['received_on']),
  );
}

class Producer {
  const Producer({
    required this.id,
    required this.lastName,
    required this.firstName,
    this.phone,
    this.memberCard,
    this.nationalId,
    this.sex,
    this.village,
    this.photoId,
    this.consentAt,
    this.source = 'app',
    this.seeds = const [],
    this.commune,
    this.areaDeclaredHa,
    this.areaValidatedHa,
    this.editedAt,
  });

  final String id;
  final String lastName;
  final String firstName;
  final String? phone;
  final String? memberCard;

  /// Numéro de carte nationale d'identité, facultatif, normalisé par [normalizeCni] (spec #51, ADR-0005).
  final String? nationalId;

  /// `F` ou `H`.
  final String? sex;
  final String? village;
  final String? photoId;

  /// Date du consentement ; absente pour un producteur importé qui n'a pas encore été vu.
  final DateTime? consentAt;

  /// `app` ou `import`.
  final String source;
  final List<Seed> seeds;

  /// Commune de l'équipe de visite (fiche de la coopérative), en lecture seule.
  final String? commune;

  /// Surfaces totales du producteur d'après la fiche de visite-validation (lecture seule, voir CONTEXT.md).
  final double? areaDeclaredHa;
  final double? areaValidatedHa;

  /// Dernière modification par une personne, telle que reçue du serveur (texte tel quel) : renvoyée avec
  /// chaque envoi pour repérer une modification faite ailleurs entre-temps (ADR-0004).
  final String? editedAt;

  String get fullName => '$firstName ${lastName.toUpperCase()}';

  Producer copyWith({
    String? lastName,
    String? firstName,
    String? phone,
    String? memberCard,
    String? nationalId,
    String? sex,
    String? village,
    String? photoId,
    DateTime? consentAt,
    List<Seed>? seeds,
  }) => Producer(
    id: id,
    lastName: lastName ?? this.lastName,
    firstName: firstName ?? this.firstName,
    phone: phone ?? this.phone,
    memberCard: memberCard ?? this.memberCard,
    nationalId: nationalId ?? this.nationalId,
    sex: sex ?? this.sex,
    village: village ?? this.village,
    photoId: photoId ?? this.photoId,
    consentAt: consentAt ?? this.consentAt,
    source: source,
    seeds: seeds ?? this.seeds,
    commune: commune,
    areaDeclaredHa: areaDeclaredHa,
    areaValidatedHa: areaValidatedHa,
    editedAt: editedAt,
  );

  /// Corps de `PUT /api/app/producers/<id>`.
  Map<String, dynamic> toPayload({List<String> deletedSeedIds = const []}) => {
    'last_name': lastName,
    'first_name': firstName,
    'phone': phone,
    'member_card': memberCard,
    'national_id': nationalId,
    'sex': sex,
    'village': village,
    'photo_id': photoId,
    'consent_at': consentAt?.toUtc().toIso8601String(),
    'seeds': [for (final s in seeds) s.toJson()],
    'deleted_seed_ids': deletedSeedIds,
    'base_edited_at': editedAt,
  };

  Map<String, dynamic> toJson() => {
    'id': id,
    ...toPayload(),
    'source': source,
    'commune': commune,
    'area_declared_ha': areaDeclaredHa,
    'area_validated_ha': areaValidatedHa,
    'edited_at': editedAt,
  }..removeWhere((k, _) => k == 'deleted_seed_ids' || k == 'base_edited_at');

  factory Producer.fromJson(Map<String, dynamic> j, {List<Seed>? seeds}) => Producer(
    id: j['id'] as String,
    lastName: j['last_name'] as String,
    firstName: j['first_name'] as String,
    phone: _s(j['phone']),
    memberCard: _s(j['member_card']),
    nationalId: _s(j['national_id']),
    sex: _s(j['sex']),
    village: _s(j['village']),
    photoId: _s(j['photo_id']),
    consentAt: DateTime.tryParse(j['consent_at'] as String? ?? ''),
    source: j['source'] as String? ?? 'app',
    seeds: seeds ?? [for (final s in (j['seeds'] as List?) ?? const []) Seed.fromJson(Map<String, dynamic>.from(s as Map))],
    commune: _s(j['commune']),
    areaDeclaredHa: (j['area_declared_ha'] as num?)?.toDouble(),
    areaValidatedHa: (j['area_validated_ha'] as num?)?.toDouble(),
    editedAt: _s(j['edited_at']),
  );

  /// Vrai si le texte du filtre correspond à une partie du nom, du prénom, du téléphone, de la carte,
  /// du village ou de la commune, sans accents ni casse (ADR-0002). Un numéro se cherche avec ou sans
  /// espaces ni indicatif.
  bool matches(String query) {
    final q = fold(query.trim());
    if (q.isEmpty) return true;
    final digits = query.replaceAll(RegExp(r'[\s+.\-]'), '');
    if (RegExp(r'^\d{2,}$').hasMatch(digits) && phone != null) {
      final own = phone!.replaceAll(RegExp(r'\D'), '');
      if (own.contains(digits) || (digits.startsWith('221') && own.contains(digits.substring(3)))) return true;
    }
    final hay = fold('$firstName $lastName ${phone ?? ''} ${memberCard ?? ''} ${village ?? ''} ${commune ?? ''}');
    return q.split(RegExp(r'\s+')).every(hay.contains);
  }
}

/// Numéro CNI saisi (« 1 751-1999 00123 ») sans espaces, tirets ni points, lettres en majuscules ; null si vide.
/// Même règle que le serveur (`apps/web/lib/cni.ts`).
String? normalizeCni(String raw) {
  final s = raw.replaceAll(RegExp(r'[\s.\-_/]'), '').toUpperCase();
  return s.isEmpty ? null : s;
}

/// Message si le numéro CNI saisi n'a pas le bon format, sinon null (vide accepté : facultatif).
String? cniError(String? raw) {
  final s = normalizeCni(raw ?? '');
  return s == null || RegExp(r'^[A-Z0-9]{13,14}$').hasMatch(s) ? null : '13 ou 14 caractères, chiffres ou lettres et chiffres';
}

/// Numéro CNI masqué pour la consultation : seuls les 4 derniers caractères restent lisibles.
String maskCni(String v) => '•••• ${v.length > 4 ? v.substring(v.length - 4) : v}';

/// Les 9 chiffres d'un numéro sénégalais (« 77 123 45 67 », « +221771234567 », « 00221… »), sinon null.
String? localPhoneDigits(String raw) {
  var d = raw.replaceAll(RegExp(r'\D'), '');
  if (d.startsWith('00')) d = d.substring(2);
  if (d.length == 12 && d.startsWith('221')) d = d.substring(3);
  return d.length == 9 ? d : null;
}

/// Minuscules sans accents, pour la recherche.
String fold(String s) {
  const from = 'àâäáãçéèêëíìîïñóòôöõúùûüýÿ';
  const to = 'aaaaaceeeeiiiinooooouuuuyy';
  final b = StringBuffer();
  for (final c in s.toLowerCase().split('')) {
    final i = from.indexOf(c);
    b.write(i >= 0 ? to[i] : c);
  }
  return b.toString();
}

/// Listes fermées reçues du serveur.
class Lists {
  const Lists({this.villages = const [], this.varieties = const [], this.irrigation = const [], this.waterSources = const []});

  final List<String> villages;
  final List<String> varieties;
  final List<String> irrigation;
  final List<String> waterSources;

  Map<String, dynamic> toJson() => {'villages': villages, 'varieties': varieties, 'irrigation': irrigation, 'water_sources': waterSources};

  factory Lists.fromJson(Map<String, dynamic>? j) {
    List<String> l(String k) => [for (final x in (j?[k] as List?) ?? const []) x as String];
    return Lists(villages: l('villages'), varieties: l('varieties'), irrigation: l('irrigation'), waterSources: l('water_sources'));
  }
}

/// Le compte connecté.
class Account {
  const Account({required this.id, required this.name, required this.phone, required this.role, this.communes = const []});

  final String id;
  final String name;
  final String phone;

  /// `admin` (voit tous les producteurs) ou `agent` (recherche dans son périmètre, ADR-0001).
  final String role;

  /// Communes attribuées (toutes pour l'admin), reçues à la synchronisation.
  final List<String> communes;

  bool get isAdmin => role == 'admin';

  Account withCommunes(List<String> c) => Account(id: id, name: name, phone: phone, role: role, communes: c);

  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'phone': phone, 'role': role, 'communes': communes};

  factory Account.fromJson(Map<String, dynamic> j) => Account(
    id: j['id'] as String,
    name: j['name'] as String,
    phone: j['phone'] as String,
    role: j['role'] as String,
    communes: [for (final c in (j['communes'] as List?) ?? const []) c as String],
  );
}

/// Un champ d'un producteur : contour relevé au GPS, surfaces, semis, irrigation, eau.
class Field {
  const Field({
    required this.id,
    required this.producerId,
    this.name,
    this.contour = const [],
    this.serverAreaHa,
    this.areaDeclaredHa,
    this.sownOn,
    this.irrigation,
    this.waterSource,
    this.photoIds = const [],
    this.editedAt,
  });

  final String id;
  final String producerId;
  final String? name;
  final List<GpsPoint> contour;

  /// Surface mesurée calculée par le serveur (PostGIS), si le champ y est déjà.
  final double? serverAreaHa;
  final double? areaDeclaredHa;

  /// `AAAA-MM-JJ`.
  final String? sownOn;
  final String? irrigation;
  final String? waterSource;

  /// Photos du champ, de zéro à [maxPhotos], dans l'ordre de prise de vue.
  final List<String> photoIds;

  /// Photos du champ au plus (CONTEXT.md).
  static const maxPhotos = 5;

  /// Comme [Producer.editedAt] (ADR-0004).
  final String? editedAt;

  Field copyWith({List<String>? photoIds}) => Field(
    id: id,
    producerId: producerId,
    name: name,
    contour: contour,
    serverAreaHa: serverAreaHa,
    areaDeclaredHa: areaDeclaredHa,
    sownOn: sownOn,
    irrigation: irrigation,
    waterSource: waterSource,
    photoIds: photoIds ?? this.photoIds,
    editedAt: editedAt,
  );

  /// Surface mesurée : calculée sur le téléphone à partir du contour (même formule que PostGIS à 0,1 % près).
  double? get measuredHa => contour.length >= 3 ? areaHa(contour) : serverAreaHa;

  /// Corps de `PUT /api/app/fields/<id>`.
  Map<String, dynamic> toPayload() => {
    'producer_id': producerId,
    'name': name,
    'contour': [for (final p in contour) p.toJson()],
    'area_declared_ha': areaDeclaredHa,
    'sown_on': sownOn,
    'irrigation': irrigation,
    'water_source': waterSource,
    'photo_ids': photoIds,
    'base_edited_at': editedAt,
  };

  Map<String, dynamic> toJson() => {
    'id': id,
    ...toPayload()..remove('base_edited_at'),
    'area_measured_ha': serverAreaHa,
    'edited_at': editedAt,
  };

  factory Field.fromJson(Map<String, dynamic> j) => Field(
    id: j['id'] as String,
    producerId: j['producer_id'] as String,
    name: _s(j['name']),
    contour: [for (final p in (j['contour'] as List?) ?? const []) GpsPoint.fromJson(Map<String, dynamic>.from(p as Map))],
    serverAreaHa: (j['area_measured_ha'] as num?)?.toDouble(),
    areaDeclaredHa: (j['area_declared_ha'] as num?)?.toDouble(),
    sownOn: _s(j['sown_on']),
    irrigation: _s(j['irrigation']),
    waterSource: _s(j['water_source']),
    // `photo_id` : champ reçu d'un serveur, ou gardé sur le téléphone, d'avant les photos multiples.
    photoIds: j['photo_ids'] is List ? [for (final x in j['photo_ids'] as List) x as String] : [?_s(j['photo_id'])],
    editedAt: _s(j['edited_at']),
  );
}

/// Visite prévue d'un champ (spec 2guntan/guis#54) : reçue du serveur ; la prochaine visite du champ la fait.
class PlannedVisit {
  const PlannedVisit({required this.id, required this.fieldId, required this.producerId, required this.dueOn, required this.reason, this.note});

  final String id;
  final String fieldId;
  final String producerId;

  /// `AAAA-MM-JJ`.
  final String dueOn;

  /// `manual`, `harvest` (visite de récolte) ou `verification` (récolte non déclarée à vérifier).
  final String reason;
  final String? note;

  static const reasons = {'manual': 'Visite prévue', 'harvest': 'Visite de récolte', 'verification': 'Visite de vérification'};

  String get reasonLabel => reasons[reason] ?? 'Visite prévue';

  /// En retard : la date prévue est passée.
  bool lateOn(DateTime today) {
    final d = DateTime.tryParse(dueOn);
    return d != null && d.isBefore(DateTime(today.year, today.month, today.day));
  }

  Map<String, dynamic> toJson() => {'id': id, 'field_id': fieldId, 'producer_id': producerId, 'due_on': dueOn, 'reason': reason, 'note': note};

  factory PlannedVisit.fromJson(Map<String, dynamic> j) => PlannedVisit(
    id: j['id'] as String,
    fieldId: j['field_id'] as String,
    producerId: j['producer_id'] as String,
    dueOn: j['due_on'] as String,
    reason: j['reason'] as String? ?? 'manual',
    note: _s(j['note']),
  );
}

/// Stade observé d'une visite : 7 choix, du semis à la récolte (docs/connaissances/pomme-de-terre-stades.md §4.1).
const observedStages = {
  'not_emerged': 'Pas encore levé',
  'leaves': 'Levée, premières feuilles',
  'cover': 'Plantes qui se touchent',
  'buds': 'Boutons floraux',
  'flowering': 'Floraison',
  'yellowing': 'Feuillage qui jaunit',
  'dry': 'Fanes sèches ou récolté',
};

/// Cause donnée par une visite de vérification (récolte non déclarée).
const verificationCauses = {
  'harvest_confirmed': 'Récolte confirmée, non déclarée',
  'haulm_killing': 'Défanage',
  'crop_dead': 'Culture morte',
  'wrong_contour': 'Contour faux',
  'harvest_forgotten': 'Récolte oubliée dans l\'app',
};

/// Visite de suivi saisie par l'agent (spec 2guntan/guis#54, ADR-0006). Jamais modifiée après envoi.
class Visit {
  const Visit({
    required this.id,
    required this.fieldId,
    required this.visitedAt,
    required this.stage,
    required this.photoId,
    this.lat,
    this.lng,
    this.accuracyM,
    this.hilled,
    this.leavesEaten,
    this.leafSpots,
    this.irrigationStopped,
    this.harvest = 'no',
    this.bags,
    this.bagKg,
    this.harvestedOn,
    this.haulmKilled = false,
    this.plannedHarvestOn,
    this.cause,
    this.note,
    this.plannedVisitId,
  });

  final String id;
  final String fieldId;
  final DateTime visitedAt;
  final String stage;
  final String photoId;
  final double? lat;
  final double? lng;
  final double? accuracyM;
  final bool? hilled;

  /// `none`, `lt10`, `ge10`.
  final String? leavesEaten;
  final bool? leafSpots;
  final bool? irrigationStopped;

  /// `no`, `partial`, `full`.
  final String harvest;
  final int? bags;
  final double? bagKg;
  final String? harvestedOn;
  final bool haulmKilled;
  final String? plannedHarvestOn;
  final String? cause;
  final String? note;
  final String? plannedVisitId;

  Map<String, dynamic> toPayload() => {
    'field_id': fieldId,
    'visited_at': visitedAt.toUtc().toIso8601String(),
    'lat': lat,
    'lng': lng,
    'accuracy_m': accuracyM,
    'stage': stage,
    'hilled': hilled,
    'leaves_eaten': leavesEaten,
    'leaf_spots': leafSpots,
    'irrigation_stopped': irrigationStopped,
    'harvest': harvest,
    if (harvest != 'no') ...{'bags': bags, 'bag_kg': bagKg, 'harvested_on': harvestedOn},
    'haulm_killed': haulmKilled,
    if (haulmKilled) 'planned_harvest_on': plannedHarvestOn,
    'cause': cause,
    'note': note,
    'photo_id': photoId,
    'planned_visit_id': plannedVisitId,
  };
}
