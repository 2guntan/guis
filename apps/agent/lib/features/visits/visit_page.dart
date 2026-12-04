import 'package:flutter/material.dart';

import '../../core/model/models.dart';
import '../../core/photos.dart';
import '../../core/services.dart';
import '../../ui/confirm.dart';
import '../../ui/dates.dart';
import '../../ui/photo_box.dart';
import '../../ui/theme.dart';
import '../fields/field_page.dart' show isoDate;

/// Position GPS prise à l'enregistrement de la visite : (latitude, longitude, précision en m), ou null.
typedef Locate = Future<({double lat, double lng, double accuracy})?> Function();

Future<({double lat, double lng, double accuracy})?> _phoneLocation() async {
  final p = await currentPosition(timeLimit: const Duration(seconds: 15));
  return p == null ? null : (lat: p.latitude, lng: p.longitude, accuracy: p.accuracy);
}

/// Visite de suivi d'un champ (spec 2guntan/guis#54, ADR-0006) : stade observé, quelques questions,
/// récolte (sacs × poids d'un sac), défanage, photo obligatoire et position GPS prise à l'enregistrement.
/// Une visite enregistrée ne se modifie plus.
class VisitPage extends StatefulWidget {
  const VisitPage({super.key, required this.services, required this.field, this.planned, this.locate, this.photo});

  final AppServices services;
  final Field field;

  /// La visite prévue qui a amené l'agent ici (motif et note affichés).
  final PlannedVisit? planned;

  /// Position fournie par les tests ; sinon celle du téléphone.
  final Locate? locate;

  /// Photo fournie par les tests.
  final LocalPhoto? photo;

  @override
  State<VisitPage> createState() => _VisitPageState();
}

class _VisitPageState extends State<VisitPage> {
  final _form = GlobalKey<FormState>();
  late final String _id = newId();
  String? _stage;
  bool? _hilled;
  String? _leavesEaten;
  bool? _leafSpots;
  bool? _irrigationStopped;
  String _harvest = 'no';
  final _bags = TextEditingController();
  final _bagKg = TextEditingController();
  String? _harvestedOn = isoDate(DateTime.now());
  bool _haulmKilled = false;
  String? _plannedHarvestOn;
  String? _cause;
  final _note = TextEditingController();
  late LocalPhoto? _photo = widget.photo;
  bool _saving = false;

  AppServices get s => widget.services;
  bool get _verification => widget.planned?.reason == 'verification';
  bool get _dirty => !_saving && (_stage != null || _photo != null || _harvest != 'no' || _haulmKilled || _note.text.trim().isNotEmpty);

  @override
  void dispose() {
    _bags.dispose();
    _bagKg.dispose();
    _note.dispose();
    super.dispose();
  }

  void _say(String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  Future<void> _pick(String? current, String help, ValueChanged<String> set, {bool future = false}) async {
    final now = DateTime.now();
    final d = await pickDate(
      context,
      initial: DateTime.tryParse(current ?? ''),
      first: now.subtract(const Duration(days: 120)),
      last: future ? now.add(const Duration(days: 60)) : now,
      helpText: help,
    );
    if (d != null) setState(() => set(isoDate(d)));
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    if (_stage == null) return _say('Choisissez le stade observé.');
    if (_photo == null) return _say('Prenez une photo du champ : elle est obligatoire.');
    if (_harvest != 'no' && _harvestedOn == null) return _say('Indiquez la date de récolte.');
    if (_haulmKilled && _plannedHarvestOn == null) return _say('Indiquez la date de récolte prévue après le défanage.');
    setState(() => _saving = true);
    try {
      final pos = await (widget.locate ?? _phoneLocation)();
      await s.saveVisit(
        Visit(
          id: _id,
          fieldId: widget.field.id,
          visitedAt: DateTime.now(),
          lat: pos?.lat,
          lng: pos?.lng,
          accuracyM: pos?.accuracy,
          stage: _stage!,
          hilled: _hilled,
          leavesEaten: _leavesEaten,
          leafSpots: _leafSpots,
          irrigationStopped: _irrigationStopped,
          harvest: _harvest,
          bags: int.tryParse(_bags.text.trim()),
          bagKg: double.tryParse(_bagKg.text.trim().replaceAll(',', '.')),
          harvestedOn: _harvestedOn,
          haulmKilled: _haulmKilled,
          plannedHarvestOn: _plannedHarvestOn,
          cause: _cause,
          note: _note.text.trim().isEmpty ? null : _note.text.trim(),
          photoId: _photo!.id,
          plannedVisitId: widget.planned?.id,
        ),
        photo: _photo!,
        producerId: widget.field.producerId,
      );
      if (!mounted) return;
      _say(pos == null ? 'Visite enregistrée sans position GPS : elle ne sera pas vérifiée.' : 'Visite enregistrée sur le téléphone.');
      Navigator.pop(context, true);
    } catch (e, st) {
      await s.errorLog.write(e, st);
      if (mounted) {
        setState(() => _saving = false);
        _say('Enregistrement impossible sur le téléphone. Libérez de la place, puis réessayez.');
      }
    }
  }

  Widget _yesNo(String key, bool? value, ValueChanged<bool?> set) => _Pills<bool>(
    keyPrefix: key,
    options: const {true: 'Oui', false: 'Non'},
    value: value,
    onChanged: set,
  );

  @override
  Widget build(BuildContext context) {
    final producer = s.producers[widget.field.producerId];
    final total = (int.tryParse(_bags.text.trim()) ?? 0) * (double.tryParse(_bagKg.text.trim().replaceAll(',', '.')) ?? 0);
    return UnsavedGuard(
      isDirty: () => _dirty,
      child: Scaffold(
        appBar: AppBar(title: Text('Visite · ${widget.field.name ?? producer?.fullName ?? 'Champ'}', maxLines: 1, overflow: TextOverflow.ellipsis)),
        bottomNavigationBar: BottomAction(
          button: FilledButton(
            key: const Key('save-visit'),
            onPressed: _saving ? null : _save,
            child: Text(_saving ? 'Position GPS…' : 'Enregistrer la visite'),
          ),
        ),
        body: Form(
          key: _form,
          child: SingleChildScrollView(
            key: const Key('visit-form'),
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (widget.planned != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 20),
                    child: Notice(
                      tone: _verification ? ChipTone.clay : ChipTone.sky,
                      title: widget.planned!.reasonLabel,
                      text: [
                        if (_verification) 'Le satellite voit une partie du champ dénudée sans récolte déclarée : regardez ce qui s\'est passé.',
                        if (widget.planned!.reason == 'harvest') 'Le champ est prêt à récolter : notez les sacs récoltés et leur poids.',
                        ?widget.planned!.note,
                      ].join(' '),
                      icon: Icons.event_outlined,
                    ),
                  ),
                if (producer != null) Text(producer.fullName, style: GuisText.sectionTitle),
                const SizedBox(height: 4),
                const Text('Faites la visite dans le champ : la position GPS est prise à l\'enregistrement.', style: GuisText.secondary),
                const SizedBox(height: 24),
                const FieldLabel('Stade observé'),
                RadioGroup<String>(
                  groupValue: _stage,
                  onChanged: (v) => setState(() => _stage = v),
                  child: Column(
                    children: [
                      for (final e in observedStages.entries)
                        RadioListTile<String>(
                          key: Key('stage-${e.key}'),
                          value: e.key,
                          title: Text(e.value),
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                const FieldLabel('Buttage fait ?'),
                _yesNo('hilled', _hilled, (v) => setState(() => _hilled = v)),
                const SizedBox(height: 16),
                const FieldLabel('Feuilles mangées'),
                _Pills<String>(
                  keyPrefix: 'leaves',
                  options: const {'none': 'Aucune', 'lt10': 'Moins de 10 %', 'ge10': '10 % ou plus'},
                  value: _leavesEaten,
                  onChanged: (v) => setState(() => _leavesEaten = v),
                ),
                const SizedBox(height: 16),
                const FieldLabel('Taches sur les feuilles ?'),
                _yesNo('spots', _leafSpots, (v) => setState(() => _leafSpots = v)),
                const SizedBox(height: 16),
                const FieldLabel('Irrigation arrêtée ?'),
                _yesNo('irrigation-stopped', _irrigationStopped, (v) => setState(() => _irrigationStopped = v)),
                const SizedBox(height: 24),
                const FieldLabel('Récolte'),
                _Pills<String>(
                  keyPrefix: 'harvest',
                  options: const {'no': 'Pas de récolte', 'partial': 'Partielle', 'full': 'Complète'},
                  value: _harvest,
                  onChanged: (v) => setState(() => _harvest = v ?? 'no'),
                ),
                if (_harvest != 'no') ...[
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          key: const Key('bags'),
                          controller: _bags,
                          keyboardType: TextInputType.number,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(labelText: 'Nombre de sacs'),
                          validator: (v) {
                            final n = int.tryParse((v ?? '').trim());
                            return n == null || n < 1 || n > 100000 ? 'Nombre de sacs' : null;
                          },
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          key: const Key('bag-kg'),
                          controller: _bagKg,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(labelText: 'Poids d\'un sac', suffixText: 'kg'),
                          validator: (v) {
                            final x = double.tryParse((v ?? '').trim().replaceAll(',', '.'));
                            return x == null || x <= 0 || x > 200 ? 'Entre 1 et 200 kg' : null;
                          },
                        ),
                      ),
                    ],
                  ),
                  if (total > 0)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text('Poids récolté : ${formatNumber(total, decimals: 0)} kg', key: const Key('harvest-total'), style: GuisText.label),
                    ),
                  const SizedBox(height: 12),
                  _DateBox(
                    key: const Key('harvested-on'),
                    label: 'Date de récolte',
                    value: _harvestedOn,
                    onTap: () => _pick(_harvestedOn, 'Date de récolte', (v) => _harvestedOn = v),
                  ),
                ],
                const SizedBox(height: 24),
                SwitchListTile(
                  key: const Key('haulm'),
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Fanes coupées ou brûlées (défanage)'),
                  value: _haulmKilled,
                  onChanged: (v) => setState(() => _haulmKilled = v),
                ),
                if (_haulmKilled)
                  _DateBox(
                    key: const Key('planned-harvest-on'),
                    label: 'Date de récolte prévue',
                    value: _plannedHarvestOn,
                    onTap: () => _pick(_plannedHarvestOn, 'Date de récolte prévue', (v) => _plannedHarvestOn = v, future: true),
                  ),
                if (_verification) ...[
                  const SizedBox(height: 24),
                  const FieldLabel('Ce que vous avez constaté'),
                  RadioGroup<String>(
                    groupValue: _cause,
                    onChanged: (v) => setState(() => _cause = v),
                    child: Column(
                      children: [
                        for (final e in verificationCauses.entries)
                          RadioListTile<String>(
                            key: Key('cause-${e.key}'),
                            value: e.key,
                            title: Text(e.value),
                            contentPadding: EdgeInsets.zero,
                            dense: true,
                          ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 24),
                const FieldLabel('Note'),
                TextFormField(
                  key: const Key('visit-note'),
                  controller: _note,
                  maxLines: 3,
                  maxLength: 500,
                  decoration: const InputDecoration(hintText: 'Facultatif'),
                ),
                const SizedBox(height: 16),
                const FieldLabel('Photo du champ (obligatoire)'),
                PhotoBox(services: s, photoId: null, pending: _photo, label: 'visit', onTaken: (p) => setState(() => _photo = p)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Pastilles à choix unique ; toucher la pastille choisie la retire.
class _Pills<T> extends StatelessWidget {
  const _Pills({required this.keyPrefix, required this.options, required this.value, required this.onChanged});

  final String keyPrefix;
  final Map<T, String> options;
  final T? value;
  final ValueChanged<T?> onChanged;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 10,
    runSpacing: 10,
    children: [
      for (final e in options.entries)
        ChoiceChip(
          key: Key('$keyPrefix-${e.key}'),
          label: Text(e.value),
          selected: value == e.key,
          onSelected: (sel) => onChanged(sel ? e.key : null),
          selectedColor: GuisColors.forest,
          checkmarkColor: Colors.white,
          backgroundColor: Colors.white,
          labelStyle: TextStyle(fontSize: 16, fontWeight: FontWeight.w500, color: value == e.key ? Colors.white : GuisColors.ink),
        ),
    ],
  );
}

class _DateBox extends StatelessWidget {
  const _DateBox({super.key, required this.label, required this.value, required this.onTap});

  final String label;
  final String? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    borderRadius: BorderRadius.circular(12),
    onTap: onTap,
    child: InputDecorator(
      decoration: InputDecoration(labelText: label, suffixIcon: const Icon(Icons.calendar_today_outlined)),
      child: Text(value == null ? '—' : formatDate(value), style: const TextStyle(fontSize: 17)),
    ),
  );
}
