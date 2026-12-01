import java.io.File;
import javax.xml.XMLConstants;
import javax.xml.transform.stream.StreamSource;
import javax.xml.validation.Schema;
import javax.xml.validation.SchemaFactory;
import javax.xml.validation.Validator;

/**
 * Validador XSD minimo, sin dependencias: usa el parser del JDK.
 * Uso: java ValidateXsd.java <documento.xml> <esquema.xsd>
 * Imprime "PASS" o "FAIL <detalle>" y sale con codigo 2 en caso de error.
 */
public class ValidateXsd {
    public static void main(String[] args) throws Exception {
        SchemaFactory factory = SchemaFactory.newInstance(XMLConstants.W3C_XML_SCHEMA_NS_URI);
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "file");
        Schema schema = factory.newSchema(new File(args[1]));
        Validator validator = schema.newValidator();
        try {
            validator.validate(new StreamSource(new File(args[0])));
            System.out.println("PASS");
        } catch (org.xml.sax.SAXException e) {
            String msg = String.valueOf(e.getMessage()).replaceAll("\\s+", " ").trim();
            System.out.println("FAIL " + msg);
            System.exit(2);
        }
    }
}
