package br.com.concursosimulator.examdiagnosis.infrastructure.importing;

import static br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader.Reason.*;

import br.com.concursosimulator.examdiagnosis.application.TakenExamPackage;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import br.com.concursosimulator.shared.infrastructure.QuestionTextSafety;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import tools.jackson.core.StreamReadConstraints;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.core.json.JsonFactory;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Leitura estrita de {@code taken-exam-package/v1} (D3), com as mesmas regras de
 * {@code skills/taken-exam-extraction/scripts/taken_exam_package.py}: UTF-8 sem BOM, sem campos extras, duplicados ou
 * nulos, profundidade até 32, limites, Base64 canônico, mídia por assinatura, SHA-256 e texto sem marcação. As imagens
 * são fotos de página (uma por página, usadas por alguma questão). O motivo devolvido é genérico; nenhum trecho do
 * pacote vai para a resposta ou para o log.
 */
public final class TakenExamPackageValidator implements TakenExamPackageReader {
    public static final String FORMAT = "taken-exam-package/v1";
    public static final int MAX_BODY_BYTES = TakenExamPackageReader.MAX_BODY_BYTES;
    static final int MAX_DEPTH = 32, MAX_QUESTIONS = 200, MAX_IMAGES = 120;
    static final int MAX_IMAGE_BYTES_TOTAL = 8 * 1024 * 1024, MAX_BASE64 = 1_398_104;
    private static final Pattern DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");
    private static final Pattern LETTER = Pattern.compile("[A-Z]");

    private static final Set<String> TOP = Set.of("format", "exam", "disciplines", "subjects", "questions", "images");
    private static final Set<String> EXAM = Set.of(
            "key",
            "title",
            "contest",
            "board",
            "year",
            "role",
            "appliedOn",
            "canonicalRoleId",
            "answerKeySource",
            "answerKeyNote");
    private static final Set<String> EXAM_REQUIRED =
            Set.of("key", "title", "contest", "board", "year", "role", "answerKeySource");
    private static final Set<String> DISCIPLINE = Set.of("key", "name", "canonicalDisciplineId");
    private static final Set<String> SUBJECT = Set.of("key", "disciplineKey", "name", "canonicalTopicId");
    private static final Set<String> QUESTION = Set.of(
            "number",
            "subjectKey",
            "theme",
            "page",
            "sourcePages",
            "statement",
            "alternatives",
            "answer",
            "marked",
            "declaredOutcome",
            "resolution");
    private static final Set<String> QUESTION_REQUIRED =
            Set.of("number", "subjectKey", "statement", "alternatives", "answer", "marked");
    private static final Set<String> ALTERNATIVE = Set.of("letter", "text");
    private static final Set<String> IMAGE = Set.of("page", "sha256", "mediaType", "base64");

    private final JsonMapper json = JsonMapper.builder(JsonFactory.builder()
                    .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
                    .streamReadConstraints(StreamReadConstraints.builder()
                            .maxNestingDepth(MAX_DEPTH)
                            .maxStringLength(MAX_BODY_BYTES)
                            .build())
                    .build())
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    @Override
    public TakenExamPackage read(byte[] body) {
        if (body == null || body.length > MAX_BODY_BYTES) throw new InvalidPackage(TOO_LARGE);
        var root = parse(body);
        try {
            return validated(root);
        } catch (InvalidPackage invalid) {
            throw invalid;
        } catch (IllegalArgumentException | NullPointerException | DateTimeException | ArithmeticException failure) {
            throw new InvalidPackage(INVALID_CONTENT);
        }
    }

    private Object parse(byte[] body) {
        String text;
        try {
            text = StandardCharsets.UTF_8
                    .newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(body))
                    .toString();
        } catch (CharacterCodingException malformed) {
            throw new InvalidPackage(MALFORMED_JSON);
        }
        if (text.startsWith("﻿")) throw new InvalidPackage(MALFORMED_JSON);
        Object root;
        try {
            root = json.readValue(text, Object.class);
        } catch (RuntimeException malformed) {
            throw new InvalidPackage(MALFORMED_JSON);
        }
        depth(root, 1);
        return root;
    }

    /** Mesma contagem do script: o próprio valor escalar conta um nível. */
    private static void depth(Object value, int level) {
        if (level > MAX_DEPTH) throw new InvalidPackage(MALFORMED_JSON);
        if (value instanceof Map<?, ?> map) for (var item : map.values()) depth(item, level + 1);
        else if (value instanceof List<?> list) for (var item : list) depth(item, level + 1);
    }

    private TakenExamPackage validated(Object root) {
        var top = object(root, TOP, TOP);
        if (!FORMAT.equals(top.get("format"))) throw new InvalidPackage(UNEXPECTED_STRUCTURE);

        var exam = object(top.get("exam"), EXAM, EXAM_REQUIRED);
        var appliedOn = optionalString(exam, "appliedOn");
        if (appliedOn != null && !DATE.matcher(appliedOn).matches()) throw new InvalidPackage(INVALID_CONTENT);
        var role = optionalString(exam, "canonicalRoleId");
        var metadata = new ExamMetadata(
                string(exam.get("key")),
                text(exam.get("title")),
                text(exam.get("contest")),
                text(exam.get("board")),
                integer(exam.get("year")),
                text(exam.get("role")),
                appliedOn == null ? null : date(appliedOn),
                role == null ? null : TargetRole.fromId(role),
                AnswerKeySource.valueOf(string(exam.get("answerKeySource"))),
                exam.containsKey("answerKeyNote") ? text(exam.get("answerKeyNote")) : null);

        var disciplines = new ArrayList<ExamDiscipline>();
        for (var item : list(top.get("disciplines"), 1, ExamCatalog.MAX_DISCIPLINES)) {
            var d = object(item, DISCIPLINE, Set.of("key", "name"));
            var canonical = optionalString(d, "canonicalDisciplineId");
            disciplines.add(new ExamDiscipline(
                    string(d.get("key")),
                    text(d.get("name")),
                    canonical == null ? null : Discipline.fromId(canonical)));
        }
        var subjects = new ArrayList<ExamSubject>();
        for (var item : list(top.get("subjects"), 1, ExamCatalog.MAX_SUBJECTS)) {
            var s = object(item, SUBJECT, Set.of("key", "disciplineKey", "name"));
            var canonical = optionalString(s, "canonicalTopicId");
            subjects.add(new ExamSubject(
                    string(s.get("key")),
                    string(s.get("disciplineKey")),
                    text(s.get("name")),
                    canonical == null ? null : Topic.fromId(canonical)));
        }
        var catalog = new ExamCatalog(disciplines, subjects);

        var drafts = new ArrayList<TakenExamPackage.QuestionDraft>();
        var pages = new HashSet<Integer>();
        for (var item : list(top.get("questions"), 1, MAX_QUESTIONS)) {
            var draft = question(item);
            drafts.add(draft);
            pages.addAll(draft.effectivePages());
        }

        var photos = photos(top.get("images"), pages);
        var digest = digest(top, photos);
        var pkg = new TakenExamPackage(digest, metadata, catalog, drafts, photos);
        // Conferência completa das invariantes do domínio (assuntos usados, fotos, limites) antes de aceitar.
        pkg.toExam(UUID.randomUUID(), UUID.randomUUID(), java.time.Instant.EPOCH, number -> UUID.randomUUID());
        return pkg;
    }

    private TakenExamPackage.QuestionDraft question(Object item) {
        var q = object(item, QUESTION, QUESTION_REQUIRED);
        var statement = block(q.get("statement"), ExamText.STATEMENT_MAX);
        var resolution = q.containsKey("resolution") ? block(q.get("resolution"), ExamText.STATEMENT_MAX) : null;
        List<Integer> sourcePages = null;
        if (q.containsKey("sourcePages")) {
            sourcePages = new ArrayList<>();
            for (var raw : list(q.get("sourcePages"), 1, ExamQuestion.MAX_SOURCE_PAGES)) sourcePages.add(integer(raw));
        }
        var letters = new ArrayList<Letter>();
        var alternatives = new ArrayList<Alternative>();
        for (var raw : list(q.get("alternatives"), ExamQuestion.MIN_ALTERNATIVES, ExamQuestion.MAX_ALTERNATIVES)) {
            var a = object(raw, ALTERNATIVE, ALTERNATIVE);
            var letter = letter(a.get("letter"));
            if (letters.contains(letter)) throw new InvalidPackage(INVALID_CONTENT);
            letters.add(letter);
            alternatives.add(new Alternative(letter, block(a.get("text"), ExamText.ALTERNATIVE_MAX)));
        }
        var answer = answer(q.get("answer"), letters);
        var markedLetters = new ArrayList<Letter>();
        for (var raw : list(q.get("marked"), 0, Integer.MAX_VALUE)) {
            var letter = letter(raw);
            if (!letters.contains(letter) || markedLetters.contains(letter)) throw new InvalidPackage(INVALID_CONTENT);
            markedLetters.add(letter);
        }
        var marked = new MarkedAnswer(markedLetters);
        QuestionOutcome declared = null;
        if (q.containsKey("declaredOutcome")) {
            declared = QuestionOutcome.valueOf(string(q.get("declaredOutcome")));
            if (declared != QuestionOutcome.of(answer, marked)) throw new InvalidPackage(OUTCOME_MISMATCH);
        }
        return new TakenExamPackage.QuestionDraft(
                integer(q.get("number")),
                string(q.get("subjectKey")),
                q.containsKey("theme") ? text(q.get("theme")) : null,
                q.containsKey("page") ? integer(q.get("page")) : null,
                sourcePages,
                statement,
                alternatives,
                answer,
                marked,
                resolution,
                declared);
    }

    private static Letter letter(Object raw) {
        var value = string(raw);
        if (!LETTER.matcher(value).matches()) throw new InvalidPackage(INVALID_CONTENT);
        return Letter.of(value);
    }

    private static AnswerKey answer(Object raw, List<Letter> letters) {
        if (!(raw instanceof Map<?, ?> map)) throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        if (map.keySet().equals(Set.of("letter"))) {
            var letter = letter(map.get("letter"));
            if (!letters.contains(letter)) throw new InvalidPackage(INVALID_CONTENT);
            return AnswerKey.of(letter);
        }
        if (map.keySet().equals(Set.of("voided")) && Boolean.TRUE.equals(map.get("voided"))) return AnswerKey.voided();
        throw new InvalidPackage(UNEXPECTED_STRUCTURE);
    }

    /** Texto transcrito (enunciado, alternativa ou resolução): texto puro, não vazio e sem marcação. */
    private static ExamText block(Object raw, int maximum) {
        return ExamText.of(text(raw), maximum, "Texto");
    }

    /** Fotos das páginas: uma por página, página de alguma questão, SHA-256 único (D3). */
    private List<PagePhoto> photos(Object raw, Set<Integer> questionPages) {
        var photos = new ArrayList<PagePhoto>();
        var present = new HashSet<String>();
        var pages = new HashSet<Integer>();
        long total = 0;
        for (var item : list(raw, 0, MAX_IMAGES)) {
            var i = object(item, IMAGE, IMAGE);
            int page = integer(i.get("page"));
            var sha = string(i.get("sha256"));
            var encoded = string(i.get("base64"));
            var media = string(i.get("mediaType"));
            if (encoded.length() > MAX_BASE64 || !present.add(sha) || !pages.add(page) || !questionPages.contains(page))
                throw new InvalidPackage(INVALID_IMAGE);
            try {
                var bytes = Base64.getDecoder().decode(encoded);
                if (!Base64.getEncoder().encodeToString(bytes).equals(encoded)) throw new InvalidPackage(INVALID_IMAGE);
                total += bytes.length;
                photos.add(new PagePhoto(page, new ExamImage(sha, ExamImage.MediaType.fromValue(media), bytes)));
            } catch (IllegalArgumentException invalid) {
                throw new InvalidPackage(INVALID_IMAGE);
            }
        }
        if (total > MAX_IMAGE_BYTES_TOTAL) throw new InvalidPackage(INVALID_IMAGE);
        return photos;
    }

    /** SHA-256 do JSON canônico com cada foto reduzida a {@code mediaType}, {@code page} e {@code sha256}. */
    private static PackageDigest digest(Map<String, Object> top, List<PagePhoto> photos) {
        var reduced = new LinkedHashMap<String, Object>(top);
        reduced.put(
                "images",
                photos.stream()
                        .map(p -> Map.<String, Object>of(
                                "mediaType",
                                p.image().mediaType().value(),
                                "page",
                                p.page(),
                                "sha256",
                                p.image().sha256()))
                        .toList());
        return new PackageDigest(sha256Hex(CanonicalJson.bytes(reduced)));
    }

    static String canonical(Object root) {
        return new String(CanonicalJson.bytes(root), StandardCharsets.UTF_8);
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(Object raw, Set<String> allowed, Set<String> required) {
        if (!(raw instanceof Map<?, ?> map)) throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        if (!allowed.containsAll(map.keySet()) || !map.keySet().containsAll(required))
            throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        for (var value : map.values()) if (value == null) throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        return (Map<String, Object>) map;
    }

    private static List<?> list(Object raw, int minimum, int maximum) {
        if (!(raw instanceof List<?> list)) throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        if (list.size() < minimum || list.size() > maximum) throw new InvalidPackage(INVALID_CONTENT);
        return list;
    }

    private static String string(Object raw) {
        if (!(raw instanceof String value)) throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        return value;
    }

    private static String optionalString(Map<String, Object> map, String field) {
        return map.containsKey(field) ? string(map.get(field)) : null;
    }

    /** Como {@code date.fromisoformat} do script: ano 0000 não existe (o calendário começa em 0001). */
    private static LocalDate date(String value) {
        var date = LocalDate.parse(value);
        if (date.getYear() < 1) throw new InvalidPackage(INVALID_CONTENT);
        return date;
    }

    /** Texto livre: também recusa marcação HTML, como o script. */
    private static String text(Object raw) {
        return markup(string(raw));
    }

    private static String markup(String value) {
        if (QuestionTextSafety.looksLikeMarkup(value)) throw new InvalidPackage(MARKUP);
        return value;
    }

    private static int integer(Object raw) {
        BigInteger value = switch (raw) {
            case Integer i -> BigInteger.valueOf(i);
            case Long l -> BigInteger.valueOf(l);
            case BigInteger b -> b;
            default -> throw new InvalidPackage(UNEXPECTED_STRUCTURE);
        };
        if (value.bitLength() > 31) throw new InvalidPackage(INVALID_CONTENT);
        return value.intValue();
    }
}
