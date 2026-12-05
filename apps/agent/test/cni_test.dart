// Numéro CNI (spec #51) : mêmes règles que le serveur (apps/web/lib/cni.ts).
import 'package:flutter_test/flutter_test.dart';
import 'package:guis/core/model/models.dart';

void main() {
  test('normalisation : espaces, tirets et points retirés, majuscules', () {
    expect(normalizeCni(' 1 751-1999.00123 '), '1751199900123');
    expect(normalizeCni('ab12 cd34 ef567'), 'AB12CD34EF567');
    expect(normalizeCni('  '), isNull);
  });

  test('format : 13 ou 14 caractères, vide accepté', () {
    expect(cniError(''), isNull);
    expect(cniError('1751199900123'), isNull);
    expect(cniError('17511999001234'), isNull);
    expect(cniError('AB12CD34EF567'), isNull);
    expect(cniError('123456789012'), isNotNull);
    expect(cniError('123456789012345'), isNotNull);
    expect(cniError('17511999001@3'), isNotNull);
  });

  test('masque : 4 derniers caractères', () {
    expect(maskCni('1751199900123'), '•••• 0123');
  });

  test('envoi et lecture : national_id', () {
    const p = Producer(id: 'x', lastName: 'Diop', firstName: 'Awa', nationalId: '1751199900123');
    expect(p.toPayload()['national_id'], '1751199900123');
    expect(Producer.fromJson(p.toJson()).nationalId, '1751199900123');
  });
}
