import 'package:flutter/material.dart';

import '../../core/model/models.dart';
import '../../core/services.dart';
import '../../ui/theme.dart';
import 'visit_page.dart';

/// Visites prévues de l'agent (spec 2guntan/guis#54), la plus ancienne date d'abord ; les retards en rouge.
class VisitsPage extends StatelessWidget {
  const VisitsPage({super.key, required this.services, this.today});

  final AppServices services;

  /// Date du jour fournie par les tests.
  final DateTime? today;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: services,
    builder: (context, _) {
      final list = services.plannedList;
      final now = today ?? DateTime.now();
      return Scaffold(
        appBar: AppBar(title: const Text('Visites prévues')),
        body: list.isEmpty
            ? const Center(
                child: Padding(
                  padding: EdgeInsets.all(32),
                  child: Text(
                    'Aucune visite prévue. Les nouvelles visites arrivent à la synchronisation.',
                    textAlign: TextAlign.center,
                    style: GuisText.secondary,
                  ),
                ),
              )
            : ListView.separated(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
                itemCount: list.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) => _PlannedTile(services: services, visit: list[i], late: list[i].lateOn(now)),
              ),
      );
    },
  );
}

class _PlannedTile extends StatelessWidget {
  const _PlannedTile({required this.services, required this.visit, required this.late});

  final AppServices services;
  final PlannedVisit visit;
  final bool late;

  @override
  Widget build(BuildContext context) {
    final field = services.fields[visit.fieldId]!;
    final producer = services.producers[visit.producerId] ?? services.producers[field.producerId];
    final color = late ? GuisColors.clayText : GuisColors.muted;
    return Material(
      color: late ? GuisColors.claySoft : GuisColors.surface,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        key: Key('planned-${visit.id}'),
        borderRadius: BorderRadius.circular(16),
        onTap: () => Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => VisitPage(services: services, field: field, planned: visit)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(producer?.fullName ?? field.name ?? 'Champ', style: GuisText.listName),
              const SizedBox(height: 2),
              Text([field.name, producer?.village].whereType<String>().join(' · '), style: GuisText.secondary),
              const SizedBox(height: 6),
              Text(
                '${visit.reasonLabel} · ${late ? 'en retard, prévue le ' : 'le '}${formatDate(visit.dueOn)}',
                style: TextStyle(fontSize: 15, fontWeight: late ? FontWeight.w700 : FontWeight.w500, color: color),
              ),
              if (visit.note != null) ...[const SizedBox(height: 4), Text(visit.note!, style: GuisText.body)],
            ],
          ),
        ),
      ),
    );
  }
}
