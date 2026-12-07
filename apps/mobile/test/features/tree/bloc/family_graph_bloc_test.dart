import 'package:bloc_test/bloc_test.dart';
import 'package:digsan_mobile/data/models/genealogy_model.dart';
import 'package:digsan_mobile/data/repositories/genealogy_repository.dart';
import 'package:digsan_mobile/features/tree/bloc/family_graph_bloc.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class MockGenealogyRepository extends Mock implements GenealogyRepository {}

void main() {
  late MockGenealogyRepository repo;

  setUpAll(() {
    registerFallbackValue(const AddRelativeRequest(as: 'child', of: 'x'));
    registerFallbackValue(const InvitePersonRequest(personId: 'x'));
    registerFallbackValue(const EarlyAccessRequest(personId: 'x', email: 'x@example.com', password: 'password123'));
  });
  setUp(() => repo = MockGenealogyRepository());

  final editor = GraphEditor.fromJson({
    'egoId': 'me',
    'persons': [
      {'id': 'me', 'displayName': 'Adi', 'sex': 'MALE', 'isMe': true, 'hasAccount': true, 'edit': 'DIRECT', 'relation': null},
      {'id': 'mom', 'displayName': 'Sri', 'sex': 'FEMALE', 'vitalStatus': 'DECEASED', 'edit': 'DIRECT', 'manage': 'DIRECT', 'relation': {'code': 'PARENT', 'label': 'Ibu'}},
    ],
    'parentages': [
      {'id': 'r1', 'parentId': 'mom', 'childId': 'me', 'kind': 'BIOLOGICAL', 'status': 'PROPOSED', 'birthOrder': 1, 'mine': ['direct']},
    ],
    'unions': [],
    'positions': {},
  });

  test('parses the editor payload', () {
    expect(editor.persons.length, 2);
    expect(editor.person('mom')!.relationLabel, 'Ibu');
    expect(editor.person('mom')!.isDeceased, isTrue);
    expect(editor.person('mom')!.manage, 'DIRECT');
    expect(editor.parentages.single.proposed, isTrue);
    expect(editor.parentages.single.mine, ['direct']);
  });

  test('add-relative request omits empty fields', () {
    const req = AddRelativeRequest(as: 'partner', of: 'me', person: {'displayName': 'Rina'}, unionStatus: 'ONGOING');
    expect(req.toJson(), {'as': 'partner', 'of': 'me', 'person': {'displayName': 'Rina'}, 'unionStatus': 'ONGOING'});
  });

  test('invite and early-access requests omit empty fields', () {
    const invite = InvitePersonRequest(personId: 'p1', email: 'sri@example.com');
    expect(invite.toJson(), {'email': 'sri@example.com'});
    const early = EarlyAccessRequest(personId: 'p1', email: 'sri@example.com', password: 'password123');
    expect(early.toJson(), {'email': 'sri@example.com', 'password': 'password123'});
  });

  test('parses an invite addressed to me', () {
    final invite = PersonInvite.fromJson({
      'token': 'tok',
      'person': {'id': 'p1', 'displayName': 'Sri', 'photo': null},
      'inviterName': 'Adi',
      'message': 'Halo',
      'expiresAt': '2026-12-31T00:00:00.000Z',
    });
    expect(invite.personId, 'p1');
    expect(invite.personName, 'Sri');
    expect(invite.inviterName, 'Adi');
  });

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'loads the graph and pending confirmations',
    setUp: () {
      when(() => repo.getEditor()).thenAnswer((_) async => editor);
      when(() => repo.pendingRelations()).thenAnswer((_) async => const [PendingRelation(kind: 'PARENTAGE', id: 'r9', description: 'Budi anak Anda')]);
    },
    build: () => FamilyGraphBloc(repo),
    act: (b) => b.add(const FamilyGraphLoadRequested()),
    expect: () => [isA<FamilyGraphLoading>(), isA<FamilyGraphLoaded>().having((s) => s.pending.length, 'pending', 1)],
  );

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'a failing confirmation list does not break the screen',
    setUp: () {
      when(() => repo.getEditor()).thenAnswer((_) async => editor);
      when(() => repo.pendingRelations()).thenThrow(Exception('boom'));
    },
    build: () => FamilyGraphBloc(repo),
    act: (b) => b.add(const FamilyGraphLoadRequested()),
    expect: () => [isA<FamilyGraphLoading>(), isA<FamilyGraphLoaded>().having((s) => s.pending, 'pending', isEmpty)],
  );

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'adding a relative reloads the graph and reports warnings',
    setUp: () {
      when(() => repo.getEditor()).thenAnswer((_) async => editor);
      when(() => repo.pendingRelations()).thenAnswer((_) async => const []);
      when(() => repo.addRelative(any())).thenAnswer((_) async => const AddRelativeResult(personId: 'p2', warnings: ['Ayah ganda']));
    },
    build: () => FamilyGraphBloc(repo),
    seed: () => FamilyGraphLoaded(editor: editor),
    act: (b) => b.add(const FamilyGraphRelativeAdded(AddRelativeRequest(as: 'parent', of: 'me', person: {'displayName': 'Budi'}))),
    expect: () => [
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', true),
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', false).having((s) => s.message, 'message', contains('Ayah ganda')).having((s) => s.isError, 'isError', false),
    ],
    verify: (_) => verify(() => repo.getEditor()).called(1),
  );

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'sending an invite reloads the graph',
    setUp: () {
      when(() => repo.getEditor()).thenAnswer((_) async => editor);
      when(() => repo.pendingRelations()).thenAnswer((_) async => const []);
      when(() => repo.invitePerson(any())).thenAnswer((_) async {});
    },
    build: () => FamilyGraphBloc(repo),
    seed: () => FamilyGraphLoaded(editor: editor),
    act: (b) => b.add(const FamilyGraphPersonInvited(InvitePersonRequest(personId: 'mom', email: 'sri@example.com'))),
    expect: () => [
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', true),
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', false).having((s) => s.message, 'message', 'Undangan terkirim'),
    ],
    verify: (_) {
      verify(() => repo.invitePerson(any())).called(1);
      verify(() => repo.getEditor()).called(1);
    },
  );

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'accepting an invite reports the server message and reloads the graph',
    setUp: () {
      when(() => repo.getEditor()).thenAnswer((_) async => editor);
      when(() => repo.pendingRelations()).thenAnswer((_) async => const []);
      when(() => repo.myInvites()).thenAnswer((_) async => const []);
      when(() => repo.acceptInvite('tok')).thenAnswer((_) async => const AcceptInviteResult(status: 'MERGED', message: 'Akun Anda sudah terhubung'));
    },
    build: () => FamilyGraphBloc(repo),
    seed: () => FamilyGraphLoaded(editor: editor),
    act: (b) => b.add(const FamilyGraphInviteAccepted('tok')),
    expect: () => [
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', true),
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', false).having((s) => s.message, 'message', 'Akun Anda sudah terhubung'),
    ],
    verify: (_) {
      verify(() => repo.acceptInvite('tok')).called(1);
      verify(() => repo.getEditor()).called(1);
    },
  );

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'creating early access reloads the graph',
    setUp: () {
      when(() => repo.getEditor()).thenAnswer((_) async => editor);
      when(() => repo.pendingRelations()).thenAnswer((_) async => const []);
      when(() => repo.createEarlyAccess(any())).thenAnswer((_) async {});
    },
    build: () => FamilyGraphBloc(repo),
    seed: () => FamilyGraphLoaded(editor: editor),
    act: (b) => b.add(const FamilyGraphEarlyAccessCreated(EarlyAccessRequest(personId: 'mom', email: 'sri@example.com', password: 'password123'))),
    expect: () => [
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', true),
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', false).having((s) => s.message, 'message', 'Akun early access dibuat'),
    ],
    verify: (_) {
      verify(() => repo.createEarlyAccess(any())).called(1);
      verify(() => repo.getEditor()).called(1);
    },
  );

  blocTest<FamilyGraphBloc, FamilyGraphState>(
    'a rejected write shows the server message and keeps the graph',
    setUp: () {
      when(() => repo.retractRelation('UNION', 'u1')).thenThrow(DioException(
        requestOptions: RequestOptions(),
        response: Response(requestOptions: RequestOptions(), statusCode: 409, data: {'message': 'Hubungan ini berasal dari silsilah lama Anda'}),
      ));
    },
    build: () => FamilyGraphBloc(repo),
    seed: () => FamilyGraphLoaded(editor: editor),
    act: (b) => b.add(const FamilyGraphRelationRetracted('UNION', 'u1')),
    expect: () => [
      isA<FamilyGraphLoaded>().having((s) => s.busy, 'busy', true),
      isA<FamilyGraphLoaded>()
          .having((s) => s.message, 'message', 'Hubungan ini berasal dari silsilah lama Anda')
          .having((s) => s.isError, 'isError', true)
          .having((s) => s.editor, 'editor', editor),
    ],
  );
}
