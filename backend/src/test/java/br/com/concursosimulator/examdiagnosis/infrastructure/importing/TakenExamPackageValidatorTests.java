package br.com.concursosimulator.examdiagnosis.infrastructure.importing;

import static br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader.Reason.*;
import static org.assertj.core.api.Assertions.*;

import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader.InvalidPackage;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader.Reason;
import br.com.concursosimulator.examdiagnosis.domain.ExamText;
import br.com.concursosimulator.examdiagnosis.domain.PagePhoto;
import br.com.concursosimulator.examdiagnosis.domain.QuestionOutcome;
import br.com.concursosimulator.examdiagnosis.domain.SourcePhoto;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** Leitor Java contra os artefatos da skill (grupo 4): vetores de digest, exemplo válido e exemplo inválido. */
class TakenExamPackageValidatorTests {
    static final Path SKILL =
            Path.of("..", "skills", "taken-exam-extraction").toAbsolutePath().normalize();
    static final JsonMapper JSON = JsonMapper.builder().build();
    final TakenExamPackageValidator validator = new TakenExamPackageValidator();

    static byte[] file(String relative) throws Exception {
        return Files.readAllBytes(SKILL.resolve(relative));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> example() throws Exception {
        return JSON.readValue(file("examples/taken-exam-package.json"), LinkedHashMap.class);
    }

    static byte[] bytes(Object value) {
        return JSON.writeValueAsBytes(value);
    }

    static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    @Test
    @SuppressWarnings("unchecked")
    void digestMatchesTheSharedVectorsOfThePythonScript() throws Exception {
        var vectors = JSON.readValue(file("references/taken-exam-digest-vectors.json"), Map.class);
        assertThat(vectors.get("format")).isEqualTo("taken-exam-digest-vectors/v1");
        var list = (List<Map<String, Object>>) vectors.get("vectors");
        assertThat(list).hasSizeGreaterThanOrEqualTo(2);
        for (var vector : list) {
            var canonical = (String) vector.get("canonical");
            assertThat(sha256(canonical.getBytes(StandardCharsets.UTF_8)))
                    .as("%s", vector.get("name"))
                    .isEqualTo(vector.get("sha256"));
            var pkg = validator.read(bytes(vector.get("package")));
            assertThat(pkg.digest().value()).as("%s", vector.get("name")).isEqualTo(vector.get("sha256"));
            var reduced = new LinkedHashMap<>((Map<String, Object>) vector.get("package"));
            reduced.put(
                    "images",
                    ((List<Map<String, Object>>) reduced.get("images"))
                            .stream()
                                    .map(i -> Map.of(
                                            "mediaType",
                                            i.get("mediaType"),
                                            "page",
                                            i.get("page"),
                                            "sha256",
                                            i.get("sha256")))
                                    .toList());
            assertThat(TakenExamPackageValidator.canonical(reduced)).isEqualTo(canonical);
        }
    }

    @Test
    void skillExampleIsAcceptedAndTheReferenceInvalidPackageIsRefused() throws Exception {
        var pkg = validator.read(file("examples/taken-exam-package.json"));
        assertThat(pkg.metadata().key()).isEqualTo("exemplo-prefeitura-2026-auxiliar");
        assertThat(pkg.questions()).hasSize(5);
        assertThat(pkg.photos()).extracting(PagePhoto::page).containsExactly(2, 3);
        var exam = pkg.toExam(UUID.randomUUID(), UUID.randomUUID(), Instant.EPOCH, number -> UUID.randomUUID());
        assertThat(exam.questions())
                .extracting(q -> q.sourcePages() + "="
                        + q.photos().stream().map(SourcePhoto::page).toList())
                .containsExactly("[2]=[2]", "[3]=[3]", "[3, 4]=[3]", "[4]=[]", "[4]=[]");
        assertThat(pkg.questions())
                .extracting(q -> QuestionOutcome.of(q.answerKey(), q.marked()))
                .containsExactly(
                        QuestionOutcome.WRONG,
                        QuestionOutcome.CORRECT,
                        QuestionOutcome.ANNULLED_MULTIPLE_MARK,
                        QuestionOutcome.BLANK,
                        QuestionOutcome.VOIDED_BY_BOARD);
        refused(file("examples/invalid-taken-exam-package.json"), OUTCOME_MISMATCH);
    }

    @Test
    void digestIgnoresFormattingAndKeyOrderButNotContent() throws Exception {
        var original = validator.read(file("examples/taken-exam-package.json")).digest();
        var reordered = new LinkedHashMap<String, Object>();
        var example = example();
        new ArrayList<>(example.keySet()).reversed().forEach(k -> reordered.put(k, example.get(k)));
        var pretty = JsonMapper.builder()
                .enable(tools.jackson.databind.SerializationFeature.INDENT_OUTPUT)
                .build()
                .writeValueAsBytes(reordered);
        assertThat(validator.read(pretty).digest()).isEqualTo(original);
        assertThat(validator
                        .read(mutated(m -> exam(m).put("title", "Outro título")))
                        .digest())
                .isNotEqualTo(original);
    }

    @Test
    void malformedJsonIsRefused() throws Exception {
        var body = new String(file("examples/taken-exam-package.json"), StandardCharsets.UTF_8);
        refused(("﻿" + body).getBytes(StandardCharsets.UTF_8), MALFORMED_JSON);
        refused(
                body.replaceFirst("\\{", "{\"format\":\"taken-exam-package/v1\",")
                        .getBytes(StandardCharsets.UTF_8),
                MALFORMED_JSON);
        refused((body + "{}").getBytes(StandardCharsets.UTF_8), MALFORMED_JSON);
        refused(body.getBytes(StandardCharsets.UTF_16), MALFORMED_JSON);
        refused(new byte[] {'{', (byte) 0xC3, '}'}, MALFORMED_JSON);
        refused("[".repeat(33).concat("]".repeat(33)).getBytes(StandardCharsets.UTF_8), MALFORMED_JSON);
        // 32 contêineres com um escalar no fundo: o escalar está no nível 33 (mesma contagem do script).
        refused(("[".repeat(32) + "1" + "]".repeat(32)).getBytes(StandardCharsets.UTF_8), MALFORMED_JSON);
        refused("{\"year\": NaN}".getBytes(StandardCharsets.UTF_8), MALFORMED_JSON);
        refused(new byte[TakenExamPackageValidator.MAX_BODY_BYTES + 1], TOO_LARGE);
    }

    @Test
    void unexpectedStructureIsRefused() throws Exception {
        refused(mutated(m -> m.put("extra", 1)), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> exam(m).put("theme", "x")), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> exam(m).put("answerKeyNote", null)), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> exam(m).remove("board")), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> exam(m).put("year", 2026.0)), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> exam(m).put("year", "2026")), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> m.put("format", "taken-exam-package/v2")), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> question(m, 0).put("answer", Map.of("voided", false))), UNEXPECTED_STRUCTURE);
        refused(
                mutated(m -> question(m, 0).put("answer", Map.of("letter", "A", "voided", true))),
                UNEXPECTED_STRUCTURE);
    }

    @Test
    void inconsistentContentIsRefused() throws Exception {
        refused(mutated(m -> question(m, 0).put("marked", List.of("F"))), INVALID_CONTENT);
        refused(mutated(m -> question(m, 0).put("marked", List.of("B", "B"))), INVALID_CONTENT);
        refused(mutated(m -> question(m, 0).put("answer", Map.of("letter", "Z"))), INVALID_CONTENT);
        refused(mutated(m -> exam(m).put("year", 1899)), INVALID_CONTENT);
        refused(mutated(m -> exam(m).put("year", 99_999_999_999L)), INVALID_CONTENT);
        refused(mutated(m -> exam(m).put("appliedOn", "2026-02-30")), INVALID_CONTENT);
        refused(mutated(m -> exam(m).put("canonicalRoleId", "inexistente")), INVALID_CONTENT);
        refused(mutated(m -> subject(m, 0).put("canonicalTopicId", "M04")), INVALID_CONTENT);
        refused(mutated(m -> question(m, 0).put("statement", "Linha\r\nseguinte")), INVALID_CONTENT);
        refused(mutated(m -> question(m, 0).put("statement", "x".repeat(20_001))), INVALID_CONTENT);
        refused(mutated(m -> question(m, 0).put("statement", " ")), INVALID_CONTENT);
        refused(mutated(m -> alternative(m, 0, 0).put("text", "")), INVALID_CONTENT);
        refused(mutated(m -> question(m, 2).put("sourcePages", List.of(3, 3))), INVALID_CONTENT);
        refused(mutated(m -> question(m, 2).put("sourcePages", List.of(4, 3))), INVALID_CONTENT);
        refused(mutated(m -> question(m, 2).put("sourcePages", List.of(2, 3))), INVALID_CONTENT);
        refused(mutated(m -> question(m, 2).put("sourcePages", List.of())), INVALID_CONTENT);
        refused(mutated(m -> question(m, 2).remove("page")), INVALID_CONTENT);
        refused(mutated(m -> question(m, 1).put("number", 1)), INVALID_CONTENT);
        refused(mutated(m -> question(m, 0).put("subjectKey", "nao-declarado")), INVALID_CONTENT);
        refused(mutated(m -> questions(m).remove(3)), INVALID_CONTENT); // lei-organica fica sem questão
        refused(mutated(m -> question(m, 1).put("declaredOutcome", "WRONG")), OUTCOME_MISMATCH);
        refused(mutated(m -> question(m, 0).put("statement", "Veja <b>isto</b>")), MARKUP);
        refused(mutated(m -> exam(m).put("title", "<script>alert(1)</script>")), MARKUP);
    }

    @Test
    void inconsistentImagesAreRefused() throws Exception {
        refused(mutated(m -> image(m).put("sha256", "0".repeat(64))), INVALID_IMAGE);
        refused(mutated(m -> image(m).put("mediaType", "image/jpeg")), INVALID_IMAGE);
        refused(mutated(m -> image(m).put("mediaType", "image/svg+xml")), INVALID_IMAGE);
        refused(mutated(m -> image(m).put("base64", image(m).get("base64") + "\n")), INVALID_IMAGE);
        refused(mutated(m -> image(m).put("base64", "%%%")), INVALID_IMAGE);
        refused(mutated(m -> images(m).add(new LinkedHashMap<>(image(m)))), INVALID_IMAGE); // página e foto repetidas
        refused(mutated(m -> image(m, 1).put("page", 2)), INVALID_IMAGE); // duas fotos da página 2
        refused(mutated(m -> image(m, 1).put("page", 9)), INVALID_IMAGE); // foto sem questão na página
        refused(mutated(m -> image(m, 1).put("page", 0)), INVALID_IMAGE);
        refused(
                mutated(m -> {
                    image(m, 1).put("sha256", image(m).get("sha256"));
                    image(m, 1).put("base64", image(m).get("base64"));
                }),
                INVALID_IMAGE); // a mesma foto em duas páginas
        refused(mutated(m -> image(m).remove("page")), UNEXPECTED_STRUCTURE);
        refused(mutated(m -> image(m).put("description", "Foto")), UNEXPECTED_STRUCTURE);
        refused(
                mutated(m -> question(m, 0).put("statement", Map.of("text", "x", "images", List.of()))),
                UNEXPECTED_STRUCTURE);
        refused(mutated(m -> alternative(m, 0, 0).put("images", List.of())), UNEXPECTED_STRUCTURE);
    }

    @Test
    void pagePhotosAreOptionalAndFollowSourcePages() throws Exception {
        // Sem nenhuma foto: válido; todas as questões ficam sem fonte.
        var without = validator.read(mutated(m -> images(m).clear()));
        assertThat(without.photos()).isEmpty();
        // A foto da página 4 passa a ser usada pela questão 3 (sourcePages [3, 4]) e pelas questões 4 e 5.
        var page4 = validator.read(mutated(m -> image(m, 1).put("page", 4)));
        var exam = page4.toExam(UUID.randomUUID(), UUID.randomUUID(), Instant.EPOCH, number -> UUID.randomUUID());
        assertThat(exam.questions())
                .extracting(q -> q.photos().stream().map(SourcePhoto::page).toList())
                .containsExactly(List.of(2), List.of(), List.of(4), List.of(4), List.of(4));
        // A página entra no digest: mudar só a página da foto muda o pacote.
        assertThat(page4.digest())
                .isNotEqualTo(
                        validator.read(file("examples/taken-exam-package.json")).digest());
    }

    /** Corpus compartilhado com {@code scripts/tests/test_taken_exam_package.py}: mesmos casos, mesma decisão. */
    @Test
    @SuppressWarnings("unchecked")
    void parityCasesSharedWithThePythonScript() throws Exception {
        var corpus = JSON.readValue(file("references/taken-exam-parity-cases.json"), Map.class);
        assertThat(corpus.get("format")).isEqualTo("taken-exam-parity-cases/v1");
        var cases = (List<Map<String, Object>>) corpus.get("cases");
        assertThat(cases).extracting(c -> c.get("accepted")).contains(true, false);
        var base = (String) corpus.get("base");
        var divergent = new ArrayList<String>();
        for (var parityCase : cases) {
            var pkg = (Map<String, Object>) JSON.readValue(file(base), LinkedHashMap.class);
            for (var change : (List<Map<String, Object>>) parityCase.get("set")) {
                var path = (List<Object>) change.get("path");
                Object target = pkg;
                for (var step : path.subList(0, path.size() - 1)) target = child(target, step);
                var last = path.getLast();
                if (target instanceof Map<?, ?> map)
                    ((Map<String, Object>) map).put((String) last, change.get("value"));
                else ((List<Object>) target).set((Integer) last, change.get("value"));
            }
            boolean accepted;
            try {
                validator.read(bytes(pkg));
                accepted = true;
            } catch (InvalidPackage refused) {
                accepted = false;
            }
            if (accepted != (Boolean) parityCase.get("accepted")) divergent.add((String) parityCase.get("name"));
        }
        assertThat(divergent).as("casos com decisão diferente da do script").isEmpty();
    }

    /** Mesmo laço do teste Python: um caractere sozinho num texto obrigatório é aceito sse não é branco nem controle. */
    @Test
    @SuppressWarnings("unchecked")
    void blankTextSetIsTheOneSharedWithThePythonScript() throws Exception {
        var corpus = JSON.readValue(file("references/taken-exam-parity-cases.json"), Map.class);
        var blank = new HashSet<Integer>();
        for (var code : (List<String>) corpus.get("whitespace")) blank.add(Integer.parseInt(code.substring(2), 16));
        assertThat(blank).contains(0xA0, 0x2007, 0x202F, 0x3000);
        var divergent = new ArrayList<String>();
        for (int code = 0; code <= Character.MAX_VALUE; code++) {
            var c = (char) code;
            if (Character.isSurrogate(c)) continue;
            boolean accepted;
            try {
                new ExamText(String.valueOf(c));
                accepted = true;
            } catch (IllegalArgumentException refused) {
                accepted = false;
            }
            if (accepted != (!blank.contains(code) && !Character.isISOControl(c)))
                divergent.add("U+%04X".formatted(code));
        }
        assertThat(divergent).isEmpty();
    }

    private static Object child(Object container, Object step) {
        return container instanceof Map<?, ?> map ? map.get(step) : ((List<?>) container).get((Integer) step);
    }

    void refused(byte[] body, Reason reason) {
        assertThatExceptionOfType(InvalidPackage.class)
                .isThrownBy(() -> validator.read(body))
                .satisfies(e -> assertThat(e.reason()).isEqualTo(reason));
    }

    static byte[] mutated(Consumer<Map<String, Object>> change) throws Exception {
        var example = example();
        change.accept(example);
        return bytes(example);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> exam(Map<String, Object> m) {
        return (Map<String, Object>) m.get("exam");
    }

    @SuppressWarnings("unchecked")
    static List<Object> questions(Map<String, Object> m) {
        return (List<Object>) m.get("questions");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> question(Map<String, Object> m, int index) {
        return (Map<String, Object>) questions(m).get(index);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> subject(Map<String, Object> m, int index) {
        return (Map<String, Object>) ((List<Object>) m.get("subjects")).get(index);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> alternative(Map<String, Object> m, int question, int index) {
        return (Map<String, Object>) ((List<Object>) question(m, question).get("alternatives")).get(index);
    }

    @SuppressWarnings("unchecked")
    static List<Object> images(Map<String, Object> m) {
        return (List<Object>) m.get("images");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> image(Map<String, Object> m) {
        return image(m, 0);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> image(Map<String, Object> m, int index) {
        return (Map<String, Object>) images(m).get(index);
    }
}
