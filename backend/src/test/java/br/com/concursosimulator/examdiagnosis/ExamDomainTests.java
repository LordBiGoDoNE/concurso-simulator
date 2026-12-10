package br.com.concursosimulator.examdiagnosis;

import static br.com.concursosimulator.examdiagnosis.ExamFixtures.*;
import static br.com.concursosimulator.examdiagnosis.domain.QuestionOutcome.*;
import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;

class ExamDomainTests {
    @Test
    void outcomeCoversEveryCombinationOfAnswerKeyAndMarking() {
        assertThat(QuestionOutcome.of(key(null), marked())).isEqualTo(VOIDED_BY_BOARD);
        assertThat(QuestionOutcome.of(key(null), marked("A"))).isEqualTo(VOIDED_BY_BOARD);
        assertThat(QuestionOutcome.of(key(null), marked("A", "B"))).isEqualTo(VOIDED_BY_BOARD);
        assertThat(QuestionOutcome.of(key("A"), marked())).isEqualTo(BLANK);
        assertThat(QuestionOutcome.of(key("A"), marked("A", "B"))).isEqualTo(ANNULLED_MULTIPLE_MARK);
        assertThat(QuestionOutcome.of(key("A"), marked("B", "C"))).isEqualTo(ANNULLED_MULTIPLE_MARK);
        assertThat(QuestionOutcome.of(key("A"), marked("A"))).isEqualTo(CORRECT);
        assertThat(QuestionOutcome.of(key("A"), marked("B"))).isEqualTo(WRONG);
        assertThat(Arrays.stream(values()).filter(QuestionOutcome::inNotebook))
                .containsExactly(WRONG, BLANK, ANNULLED_MULTIPLE_MARK);
        assertThat(Arrays.stream(values()).filter(o -> !o.counted())).containsExactly(VOIDED_BY_BOARD);
    }

    /** Branco segue {@code str.isspace()} do script (D3): espaços Unicode sem quebra também contam. */
    @Test
    void unicodeSpacesWithoutBreakAreBlankLikeInThePythonScript() {
        for (var blank : List.of(" ", " ", " ", "　", " ", "  	")) {
            assertThatIllegalArgumentException().isThrownBy(() -> new ExamText(blank));
            assertThatIllegalArgumentException().isThrownBy(() -> new ExamDiscipline("d", blank, null));
        }
        assertThat(new ExamText("a b").text()).isEqualTo("a b");
        assertThat(new ExamDiscipline("d", "Língua Portuguesa", null).name()).contains(" ");
        assertThat(new ExamText("​").text()).isEqualTo("​"); // não é branco no Python
    }

    @Test
    void valueObjectsRejectInvalidInput() {
        assertThatIllegalArgumentException().isThrownBy(() -> Letter.of("a"));
        assertThatIllegalArgumentException().isThrownBy(() -> Letter.of("AB"));
        assertThatIllegalArgumentException().isThrownBy(() -> marked("A", "A"));
        assertThatIllegalArgumentException().isThrownBy(() -> AnswerKey.of(null));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText(" "));
        // Sem imagens dentro do texto: a figura aparece na foto da página, então o texto nunca pode ser vazio.
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText(""));
        assertThatIllegalArgumentException().isThrownBy(() -> ExamText.of("texto\u0007", 100, "Enunciado"));
        assertThatIllegalArgumentException().isThrownBy(() -> ExamText.of("a\r\nb", 100, "Enunciado"));
        assertThat(ExamText.of("linha\n\tcom tab", 100, "Enunciado").text()).contains("\t");
        assertThatIllegalArgumentException().isThrownBy(() -> ExamText.of("x".repeat(101), 100, "E"));
        assertThatIllegalArgumentException().isThrownBy(() -> ExamText.of("\uD800", 100, "E"));
        // O construtor canônico, usado pela reconstrução da persistência, aplica as mesmas regras de texto.
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText("texto\u0007"));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText("a\r\nb"));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText("x\uDC00"));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText("x\uD800"));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamText("x".repeat(ExamText.STATEMENT_MAX + 1)));
        assertThat(new ExamText("x".repeat(ExamText.STATEMENT_MAX)).text()).hasSize(ExamText.STATEMENT_MAX);
        assertThat(new ExamText("emoji 😀\n\tok").text()).contains("\t");
        assertThatIllegalArgumentException().isThrownBy(() -> new SourcePhoto(1, "B".repeat(64)));
        assertThatIllegalArgumentException().isThrownBy(() -> new SourcePhoto(0, "b".repeat(64)));
        assertThatIllegalArgumentException().isThrownBy(() -> new PagePhoto(ExamQuestion.MAX_PAGE + 1, png()));
        assertThat(new SourcePhoto(4, "b".repeat(64)).description()).isEqualTo("Foto da página 4 da prova");
        assertThatIllegalArgumentException().isThrownBy(() -> metadata("Chave-Maiuscula"));
        assertThatIllegalArgumentException().isThrownBy(() -> metadata("-comeca-com-hifen"));
        assertThatIllegalArgumentException().isThrownBy(() -> new PackageDigest("abc"));
    }

    @Test
    void roleLimitsApplyWhenBlocksAreBuiltByCanonicalConstructors() {
        var longAlternative = text("x".repeat(ExamText.ALTERNATIVE_MAX + 1));
        assertThatIllegalArgumentException().isThrownBy(() -> new Alternative(Letter.of("A"), longAlternative));
        assertThat(new Alternative(Letter.of("A"), text("x".repeat(ExamText.ALTERNATIVE_MAX)))
                        .content()
                        .text())
                .hasSize(ExamText.ALTERNATIVE_MAX);
        var longest = text("x".repeat(ExamText.STATEMENT_MAX));
        var question = ExamQuestion.create(
                UUID.randomUUID(),
                1,
                "crase",
                null,
                null,
                null,
                longest,
                alternatives("A", "B"),
                key("A"),
                marked("A"),
                longest,
                List.of(),
                null);
        assertThat(question.statement().text()).hasSize(ExamText.STATEMENT_MAX);
        assertThat(question.resolution()).contains(longest);
    }

    @Test
    void questionGuardsAlternativesAnswerKeyMarkingAndDeclaredOutcome() {
        var id = UUID.randomUUID();
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        1,
                        "crase",
                        null,
                        null,
                        null,
                        text("E"),
                        alternatives("A"),
                        key("A"),
                        marked(),
                        null,
                        List.of(),
                        null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        1,
                        "crase",
                        null,
                        null,
                        null,
                        text("E"),
                        alternatives("A", "A"),
                        key("A"),
                        marked(),
                        null,
                        List.of(),
                        null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        1,
                        "crase",
                        null,
                        null,
                        null,
                        text("E"),
                        alternatives("A", "B"),
                        key("C"),
                        marked(),
                        null,
                        List.of(),
                        null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        1,
                        "crase",
                        null,
                        null,
                        null,
                        text("E"),
                        alternatives("A", "B"),
                        key("A"),
                        marked("E"),
                        null,
                        List.of(),
                        null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        0,
                        "crase",
                        null,
                        null,
                        null,
                        text("E"),
                        alternatives("A", "B"),
                        key("A"),
                        marked(),
                        null,
                        List.of(),
                        null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        1,
                        "crase",
                        null,
                        0,
                        null,
                        text("E"),
                        alternatives("A", "B"),
                        key("A"),
                        marked(),
                        null,
                        List.of(),
                        null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamQuestion.create(
                        id,
                        1,
                        "crase",
                        null,
                        null,
                        null,
                        text("E"),
                        alternatives("A", "B"),
                        key("A"),
                        marked("B"),
                        null,
                        List.of(),
                        CORRECT));
        var ok = ExamQuestion.create(
                id,
                1,
                "crase",
                "Crase antes de palavra feminina",
                3,
                null,
                text("E"),
                alternatives("A", "B"),
                key("A"),
                marked("B"),
                text("Resolução"),
                List.of(),
                WRONG);
        assertThat(ok.outcome()).isEqualTo(WRONG);
        assertThat(ok.theme()).contains("Crase antes de palavra feminina");
    }

    @Test
    void takenExamRequiresCoherentCatalogQuestionsAndImages() {
        assertThat(exam().questions()).extracting(ExamQuestion::number).containsExactly(1, 2, 3, 4, 5, 6);
        var meta = metadata("prova");
        var digest = new PackageDigest(DIGEST);
        var id = UUID.randomUUID();
        // assunto declarado sem questão
        assertThatIllegalArgumentException()
                .isThrownBy(() -> TakenExam.create(
                        id, OWNER, meta, digest, NOW, catalog(), questions().subList(0, 4), List.of()));
        // número repetido
        var repeated = new ArrayList<>(questions());
        repeated.add(ExamQuestion.create(
                UUID.randomUUID(),
                1,
                "crase",
                null,
                null,
                null,
                text("E"),
                alternatives("A", "B"),
                key("A"),
                marked(),
                null,
                List.of(),
                null));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), repeated, List.of()));
        // assunto não declarado
        var unknown = new ArrayList<>(questions());
        unknown.add(question(7, "desconhecido", "A", "A"));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), unknown, List.of()));
    }

    /** Questão com páginas de origem e fotos: cada questão se liga às fotos das suas páginas que vieram no pacote. */
    static ExamQuestion onPages(int number, Integer page, List<Integer> sourcePages, SourcePhoto... photos) {
        return ExamQuestion.create(
                UUID.nameUUIDFromBytes(("p" + number).getBytes()),
                number,
                "crase",
                null,
                page,
                sourcePages,
                text("Enunciado " + number),
                alternatives("A", "B"),
                key("A"),
                marked("A"),
                null,
                List.of(photos),
                null);
    }

    @Test
    void sourcePagesDefaultToPageAndMustBeAscendingAndStartAtPage() {
        assertThat(onPages(7, 4, null).sourcePages()).containsExactly(4);
        assertThat(onPages(7, null, null).sourcePages()).isEmpty();
        assertThat(onPages(7, 4, List.of(4, 5, 7)).sourcePages()).containsExactly(4, 5, 7);
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, 4, List.of(4, 4)));
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, 4, List.of(5, 4)));
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, 4, List.of(3, 4)));
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, null, List.of(4)));
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, 4, List.of()));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> onPages(7, 1, List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)));
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, 4, List.of(4, 10_000)));
        // Fotos só das páginas de origem, uma por página, em ordem de página.
        var four = new SourcePhoto(4, "4".repeat(64));
        var five = new SourcePhoto(5, "5".repeat(64));
        assertThat(onPages(7, 4, List.of(4, 5), five, four).photos()).containsExactly(four, five);
        assertThatIllegalArgumentException().isThrownBy(() -> onPages(7, 4, null, five));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> onPages(7, 4, null, four, new SourcePhoto(4, "6".repeat(64))));
        assertThat(onPages(7, 4, List.of(4, 5)).photos()).isEmpty(); // sem foto: sem fonte, mas válida
    }

    @Test
    void pagePhotosAreOptionalOnePerPageAndAlwaysUsedByAQuestion() {
        var id = UUID.randomUUID();
        var meta = metadata("prova");
        var digest = new PackageDigest(DIGEST);
        var page3 = photo(3, 1);
        var page4 = photo(4, 2);
        var linked = new ArrayList<>(questions());
        linked.add(onPages(7, 3, List.of(3, 4), page3.source(), page4.source()));
        linked.add(onPages(8, 4, null, page4.source()));
        var exam = TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), linked, List.of(page4, page3));
        assertThat(exam.photos()).extracting(PagePhoto::page).containsExactly(3, 4);
        // Sem nenhuma foto: válido (as questões ficam sem fonte).
        var withoutPhotos = new ArrayList<>(questions());
        withoutPhotos.add(onPages(7, 3, List.of(3, 4)));
        assertThat(TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), withoutPhotos, List.of())
                        .photos())
                .isEmpty();
        // Foto de página que nenhuma questão usa.
        assertThatIllegalArgumentException()
                .isThrownBy(
                        () -> TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), questions(), List.of(page3)));
        // Duas fotos para a mesma página e a mesma foto em duas páginas.
        assertThatIllegalArgumentException()
                .isThrownBy(() -> TakenExam.create(
                        id, OWNER, meta, digest, NOW, catalog(), linked, List.of(page3, page4, photo(4, 3))));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> TakenExam.create(
                        id,
                        OWNER,
                        meta,
                        digest,
                        NOW,
                        catalog(),
                        linked,
                        List.of(page3, new PagePhoto(4, page3.image()))));
        // Questão sem a ligação à foto da sua página que veio no pacote.
        var unlinked = new ArrayList<>(questions());
        unlinked.add(onPages(7, 3, List.of(3, 4), page3.source()));
        unlinked.add(onPages(8, 4, null, page4.source()));
        assertThatIllegalArgumentException()
                .isThrownBy(() ->
                        TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), unlinked, List.of(page3, page4)));
        // Ligação a uma foto que não veio no pacote.
        assertThatIllegalArgumentException()
                .isThrownBy(() -> TakenExam.create(id, OWNER, meta, digest, NOW, catalog(), linked, List.of(page3)));
    }

    static PagePhoto photo(int page, int seed) {
        var bytes = new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, (byte) seed};
        return new PagePhoto(page, new ExamImage(ExamImage.sha256Of(bytes), ExamImage.MediaType.PNG, bytes));
    }

    @Test
    void imageIsCheckedByMagicBytesSizeAndDigest() {
        var png = png();
        assertThat(png.mediaType()).isEqualTo(ExamImage.MediaType.PNG);
        var bytes = png.bytes();
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamImage(png.sha256(), ExamImage.MediaType.JPEG, bytes));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamImage("d".repeat(64), ExamImage.MediaType.PNG, bytes));
        var jpeg = new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 0x00};
        assertThat(new ExamImage(ExamImage.sha256Of(jpeg), ExamImage.MediaType.JPEG, jpeg).size())
                .isEqualTo(4);
        var huge = new byte[ExamImage.MAX_BYTES + 1];
        System.arraycopy(bytes, 0, huge, 0, bytes.length);
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamImage(ExamImage.sha256Of(huge), ExamImage.MediaType.PNG, huge));
        assertThatIllegalArgumentException().isThrownBy(() -> ExamImage.MediaType.fromValue("image/svg+xml"));
    }

    @Test
    void catalogRequiresCanonicalTopicInsideCanonicalDisciplineOfOwner() {
        var portuguese = new ExamDiscipline("portugues", "Português", Discipline.PORTUGUESE);
        var local = new ExamDiscipline("local", "Local", null);
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamCatalog(
                        List.of(portuguese), List.of(new ExamSubject("mmc", "portugues", "MMC", Topic.M02))));
        assertThatIllegalArgumentException()
                .isThrownBy(
                        () -> new ExamCatalog(List.of(local), List.of(new ExamSubject("x", "local", "X", Topic.P07))));
        assertThatIllegalArgumentException()
                .isThrownBy(
                        () -> new ExamCatalog(List.of(portuguese), List.of(new ExamSubject("x", "outra", "X", null))));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamCatalog(List.of(portuguese, portuguese), List.of()));
    }

    @Test
    void catalogMergeReusesIdenticalKeysCreatesNewOnesAndReportsConflicts() {
        var declared = catalog();
        var first = CatalogMerge.merge(List.of(), List.of(), declared);
        assertThat(first.hasConflicts()).isFalse();
        assertThat(first.newDisciplines()).hasSize(2);
        assertThat(first.newSubjects()).hasSize(3);
        var again = CatalogMerge.merge(declared.disciplines(), declared.subjects(), declared);
        assertThat(again.hasConflicts()).isFalse();
        assertThat(again.newDisciplines()).isEmpty();
        assertThat(again.newSubjects()).isEmpty();
        var renamed = new ExamDiscipline("portugues", "Português", Discipline.PORTUGUESE);
        var moved = new ExamSubject("crase", "portugues", "Crase", Topic.P04);
        var conflict = CatalogMerge.merge(List.of(renamed), List.of(moved), declared);
        assertThat(conflict.conflicts()).containsExactly("discipline:portugues", "subject:crase");
        assertThat(conflict.newDisciplines()).isEmpty();
        assertThat(conflict.newSubjects()).isEmpty();
        var many = new ArrayList<ExamSubject>();
        var existing = new ArrayList<ExamSubject>();
        for (int i = 0; i < 25; i++) {
            many.add(new ExamSubject("s" + (100 + i), "portugues", "Assunto " + i, null));
            existing.add(new ExamSubject("s" + (100 + i), "portugues", "Outro " + i, null));
        }
        var big = new ExamCatalog(
                List.of(new ExamDiscipline("portugues", "Língua Portuguesa", Discipline.PORTUGUESE)), many);
        assertThat(CatalogMerge.merge(List.of(), existing, big).conflicts())
                .hasSize(CatalogMerge.MAX_REPORTED_CONFLICTS);
    }

    @Test
    void retryIsCreatedByQuestionAndDrivesNotebookStatus() {
        var wrong = question(2, "concordancia", "B", "C");
        var op = UUID.randomUUID();
        var miss = wrong.retry(UUID.randomUUID(), OWNER, op, Letter.of("A"), NOW);
        assertThat(miss.correct()).isFalse();
        assertThat(miss.replays(wrong.id(), Letter.of("A"))).isTrue();
        assertThat(miss.replays(wrong.id(), Letter.of("B"))).isFalse();
        assertThat(NotebookStatus.of(wrong.outcome(), List.of())).isEqualTo(NotebookStatus.PENDING);
        assertThat(NotebookStatus.of(wrong.outcome(), List.of(miss))).isEqualTo(NotebookStatus.PENDING);
        var hit = wrong.retry(UUID.randomUUID(), OWNER, UUID.randomUUID(), Letter.of("B"), NOW);
        assertThat(hit.correct()).isTrue();
        assertThat(NotebookStatus.of(wrong.outcome(), List.of(miss, hit))).isEqualTo(NotebookStatus.RESOLVED);
        assertThat(NotebookStatus.PENDING.revealsAnswer()).isFalse();
        assertThat(NotebookStatus.RESOLVED.revealsAnswer()).isTrue();
        var correct = question(1, "concordancia", "A", "A");
        assertThat(NotebookStatus.of(correct.outcome(), List.of())).isEqualTo(NotebookStatus.NOT_IN_NOTEBOOK);
        assertThat(correct.retry(UUID.randomUUID(), OWNER, UUID.randomUUID(), Letter.of("B"), NOW)
                        .correct())
                .isFalse();
        var voided = question(6, "estatuto-municipal", null, "D");
        assertThatIllegalArgumentException()
                .isThrownBy(() -> voided.retry(UUID.randomUUID(), OWNER, UUID.randomUUID(), Letter.of("A"), NOW));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> wrong.retry(UUID.randomUUID(), OWNER, UUID.randomUUID(), Letter.of("E"), NOW));
    }

    @Test
    void diagnosisCountsOutcomesBySubjectAndDisciplineAndOrdersPriorities() {
        var d = exam().diagnosis();
        assertThat(d.totals()).isEqualTo(new ExamDiagnosis.Counts(2, 1, 1, 1, 1, 1));
        assertThat(d.totals().assessed()).isEqualTo(5);
        assertThat(d.totals().percentage()).isEqualByComparingTo(new BigDecimal("40.00"));
        assertThat(d.examCount()).isEqualTo(1);
        assertThat(d.pending()).isEqualTo(3);
        assertThat(d.subjects())
                .extracting(ExamDiagnosis.SubjectMetric::key)
                .containsExactly("estatuto-municipal", "concordancia", "crase");
        var statute = d.subjects().getFirst();
        assertThat(statute.counts().assessed()).isEqualTo(1);
        assertThat(statute.counts().percentage()).isEqualByComparingTo(BigDecimal.ZERO);
        // estatuto: 1/1 erro; concordância e crase: 1/2, empate desfeito pela chave
        assertThat(d.priorities()).containsExactly("estatuto-municipal", "concordancia", "crase");
        assertThat(d.disciplines())
                .extracting(m ->
                        m.key() + ":" + m.counts().correct() + "/" + m.counts().assessed())
                .containsExactly("legislacao-local:0/1", "portugues:2/4");
    }

    @Test
    void consolidatedDiagnosisCountsExamsPendingAndPriorityTieBreaks() {
        var catalog = catalog();
        var a = UUID.randomUUID();
        var b = UUID.randomUUID();
        var evidence = List.of(
                new ExamDiagnosis.Evidence(a, "concordancia", WRONG, NotebookStatus.RESOLVED),
                new ExamDiagnosis.Evidence(b, "concordancia", WRONG, NotebookStatus.PENDING),
                new ExamDiagnosis.Evidence(b, "concordancia", CORRECT, NotebookStatus.NOT_IN_NOTEBOOK),
                new ExamDiagnosis.Evidence(b, "concordancia", CORRECT, NotebookStatus.NOT_IN_NOTEBOOK),
                new ExamDiagnosis.Evidence(a, "crase", BLANK, NotebookStatus.PENDING),
                new ExamDiagnosis.Evidence(a, "crase", CORRECT, NotebookStatus.NOT_IN_NOTEBOOK),
                new ExamDiagnosis.Evidence(a, "estatuto-municipal", VOIDED_BY_BOARD, NotebookStatus.NOT_IN_NOTEBOOK));
        var d = ExamDiagnosis.calculate(catalog, evidence);
        assertThat(d.examCount()).isEqualTo(2);
        assertThat(d.pending()).isEqualTo(2);
        var concordance = d.subjects().stream()
                .filter(s -> s.key().equals("concordancia"))
                .findFirst()
                .orElseThrow();
        assertThat(concordance.exams()).isEqualTo(2);
        assertThat(concordance.pending()).isEqualTo(1);
        // concordância 2/4 e crase 1/2 empatam na proporção; vence quem tem mais erros
        assertThat(d.priorities()).containsExactly("concordancia", "crase");
        var statute = d.subjects().stream()
                .filter(s -> s.key().equals("estatuto-municipal"))
                .findFirst()
                .orElseThrow();
        assertThat(statute.counts().percentage()).isNull();
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamDiagnosis.Evidence(a, "crase", CORRECT, NotebookStatus.PENDING));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> ExamDiagnosis.calculate(
                        catalog,
                        List.of(new ExamDiagnosis.Evidence(a, "fora", CORRECT, NotebookStatus.NOT_IN_NOTEBOOK))));
    }

    @Test
    void doubleMarkingTellsWhetherTheKeyWasAmongTheMarkedLettersAndTheDiagnosisCountsIt() {
        var withKey = question(1, "concordancia", "A", "A", "B");
        var withoutKey = question(2, "concordancia", "A", "B", "C");
        assertThat(withKey.markedIncludesKey()).contains(true);
        assertThat(withoutKey.markedIncludesKey()).contains(false);
        assertThat(question(3, "crase", "A", "A").markedIncludesKey()).isEmpty();
        assertThat(question(4, "crase", "A", "B").markedIncludesKey()).isEmpty();
        assertThat(question(5, "crase", "A").markedIncludesKey()).isEmpty();
        assertThat(question(6, "estatuto-municipal", null, "A", "B").markedIncludesKey())
                .isEmpty();

        var a = UUID.randomUUID();
        var d = ExamDiagnosis.calculate(
                catalog(),
                List.of(
                        new ExamDiagnosis.Evidence(
                                a, "concordancia", ANNULLED_MULTIPLE_MARK, NotebookStatus.PENDING, true),
                        new ExamDiagnosis.Evidence(
                                a, "concordancia", ANNULLED_MULTIPLE_MARK, NotebookStatus.RESOLVED, false),
                        new ExamDiagnosis.Evidence(a, "crase", ANNULLED_MULTIPLE_MARK, NotebookStatus.PENDING, true),
                        new ExamDiagnosis.Evidence(a, "crase", WRONG, NotebookStatus.PENDING)));
        assertThat(d.totals()).isEqualTo(new ExamDiagnosis.Counts(0, 1, 0, 3, 0, 2));
        assertThat(d.subjects())
                .extracting(s ->
                        s.key() + ":" + s.counts().annulled() + "/" + s.counts().annulledIncludingKey())
                .containsExactly("estatuto-municipal:0/0", "concordancia:2/1", "crase:1/1");
        assertThat(d.disciplines())
                .extracting(m -> m.key() + ":" + m.counts().annulledIncludingKey())
                .containsExactly("legislacao-local:0", "portugues:2");
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new ExamDiagnosis.Evidence(a, "crase", WRONG, NotebookStatus.PENDING, true));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamDiagnosis.Counts(0, 0, 0, 1, 0, 2));
        assertThatIllegalArgumentException().isThrownBy(() -> new ExamDiagnosis.Counts(0, -1, 0, 0, 0, 0));
    }

    static ExamImage png() {
        var bytes = new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 0};
        return new ExamImage(ExamImage.sha256Of(bytes), ExamImage.MediaType.PNG, bytes);
    }
}
