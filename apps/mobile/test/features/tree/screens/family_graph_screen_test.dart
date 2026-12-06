import 'package:digsan_mobile/data/models/genealogy_model.dart';
import 'package:digsan_mobile/data/repositories/genealogy_repository.dart';
import 'package:digsan_mobile/features/tree/bloc/family_graph_bloc.dart';
import 'package:digsan_mobile/features/tree/screens/family_graph_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class MockGenealogyRepository extends Mock implements GenealogyRepository {}

void main() {
  final editor = GraphEditor.fromJson({
    'egoId': 'me',
    'persons': [
      {'id': 'me', 'displayName': 'Adi', 'sex': 'MALE', 'isMe': true, 'hasAccount': true, 'edit': 'DIRECT'},
      {'id': 'wife', 'displayName': 'Sri', 'sex': 'FEMALE', 'edit': 'DIRECT', 'relation': {'code': 'PARTNER', 'label': 'Istri'}},
      {'id': 'dad', 'displayName': 'Budi', 'sex': 'MALE', 'edit': 'DIRECT', 'relation': {'code': 'PARENT', 'label': 'Ayah'}},
      {'id': 'gp', 'displayName': 'Karto', 'sex': 'MALE', 'vitalStatus': 'DECEASED', 'edit': 'DIRECT', 'relation': {'code': 'GRANDPARENT', 'label': 'Simbah'}},
      {'id': 'kid', 'displayName': 'Citra', 'sex': 'FEMALE', 'edit': 'DIRECT', 'relation': {'code': 'CHILD', 'label': 'Anak'}},
    ],
    'parentages': [
      {'id': 'p1', 'parentId': 'dad', 'childId': 'me', 'kind': 'BIOLOGICAL', 'status': 'CONFIRMED', 'mine': ['direct']},
      {'id': 'p2', 'parentId': 'gp', 'childId': 'dad', 'kind': 'BIOLOGICAL', 'status': 'CONFIRMED', 'mine': ['direct']},
      {'id': 'p3', 'parentId': 'me', 'childId': 'kid', 'kind': 'BIOLOGICAL', 'status': 'CONFIRMED', 'mine': ['direct']},
      {'id': 'p4', 'parentId': 'wife', 'childId': 'kid', 'kind': 'ADOPTIVE', 'status': 'PROPOSED', 'mine': ['direct']},
    ],
    'unions': [
      {'id': 'u1', 'aId': 'me', 'bId': 'wife', 'status': 'ONGOING', 'confirmStatus': 'PROPOSED', 'mine': ['direct']},
    ],
  });

  testWidgets('draws the core, opens a branch and a person sheet', (tester) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    final repo = MockGenealogyRepository();
    when(() => repo.getEditor()).thenAnswer((_) async => editor);
    when(() => repo.pendingRelations()).thenAnswer((_) async => const []);

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: BlocProvider(create: (_) => FamilyGraphBloc(repo), child: const FamilyGraphScreen())),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Silsilah Saya'), findsOneWidget);
    expect(find.text('Adi'), findsOneWidget);
    expect(find.text('Istri'), findsOneWidget);
    expect(find.text('Citra'), findsOneWidget);
    // The grandfather is outside the core until the father's parents branch is opened.
    expect(find.text('Karto'), findsNothing);

    await tester.tap(find.byTooltip('Orang tua (1)'));
    await tester.pumpAndSettle();
    expect(find.text('Karto'), findsOneWidget);
    expect(find.byType(InputChip), findsOneWidget);

    await tester.tap(find.text('Sri'));
    await tester.pumpAndSettle();
    expect(find.text('Tambah keluarga'), findsOneWidget);
    expect(find.textContaining('Menunggu konfirmasi'), findsWidgets);
    expect(tester.takeException(), isNull);
  });
}
