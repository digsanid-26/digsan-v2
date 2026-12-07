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
  setUpAll(() => registerFallbackValue(const AddRelativeRequest(as: 'sibling', of: 'me')));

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
    when(() => repo.myInvites()).thenAnswer((_) async => const []);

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
    expect(find.text('Undang pemiliknya ke Digsan'), findsOneWidget);

    await tester.tap(find.text('Undang pemiliknya ke Digsan'));
    await tester.pumpAndSettle();
    expect(find.text('Undang Sri'), findsOneWidget);
    expect(find.text('Kirim undangan'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('sibling wizard records a half sibling through the shared parent', (tester) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    final repo = MockGenealogyRepository();
    when(() => repo.getEditor()).thenAnswer((_) async => editor);
    when(() => repo.pendingRelations()).thenAnswer((_) async => const []);
    when(() => repo.myInvites()).thenAnswer((_) async => const []);
    when(() => repo.addRelative(any())).thenAnswer((_) async => const AddRelativeResult(personId: 'new'));

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: BlocProvider(create: (_) => FamilyGraphBloc(repo), child: const FamilyGraphScreen())),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Adi'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Saudara'));
    await tester.pumpAndSettle();

    expect(find.text('Jenis saudara'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'Dina');
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Seayah — hanya satu ayah').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Simpan'));
    await tester.pumpAndSettle();

    final captured = verify(() => repo.addRelative(captureAny<AddRelativeRequest>())).captured.single as AddRelativeRequest;
    expect(captured.as, 'sibling');
    expect(captured.sharedParentIds, ['dad']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('shows and accepts a person invite', (tester) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    final repo = MockGenealogyRepository();
    const invite = PersonInvite(token: 'tok', personId: 'p9', personName: 'Sri', inviterName: 'Adi');
    when(() => repo.getEditor()).thenAnswer((_) async => editor);
    when(() => repo.pendingRelations()).thenAnswer((_) async => const []);
    when(() => repo.myInvites()).thenAnswer((_) async => const [invite]);
    when(() => repo.acceptInvite('tok')).thenAnswer((_) async => const AcceptInviteResult(status: 'MERGED', message: 'Akun Anda sudah terhubung'));

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: BlocProvider(create: (_) => FamilyGraphBloc(repo), child: const FamilyGraphScreen())),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Menunggu konfirmasi'));
    await tester.pumpAndSettle();
    expect(find.text('Undangan silsilah'), findsOneWidget);
    expect(find.text('Terhubung sebagai Sri'), findsOneWidget);

    await tester.tap(find.text('Terima undangan'));
    await tester.pumpAndSettle();
    verify(() => repo.acceptInvite('tok')).called(1);
    expect(tester.takeException(), isNull);
  });
}
