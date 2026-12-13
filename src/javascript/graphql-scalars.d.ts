// The JSON values of the custom scalars of the Jahia schema, which gql.tada cannot read from it
import "gql.tada";

declare module "gql.tada" {
  interface setupSchema {
    scalars: {
      Date: string;
      Long: number;
    };
  }
}
